import { useEffect, useRef, useState } from 'react';
import { Users, UserPlus, Trash2, Pencil, AlertCircle, Check } from 'lucide-react';
import { listUsuarios, createUsuario, updateUsuario, deleteUsuario } from '../usuariosApi.js';
import { listEmpreiteiras } from '../empreiteirasApi.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useAvisoAoSair } from '../avisoAoSair.js';

// Tela "Usuários" (exclusiva COPEL). CRUD completo dos usuários do sistema:
// cadastrar, editar e excluir. Ao escolher tipo EMPREITEIRA, exige vincular
// a uma empreiteira já cadastrada (puxada da tela Empreiteiras). Não existe
// tela de auto-cadastro — o primeiro usuário sempre nasce por script.

const inputCls =
  'w-full px-3.5 py-2.5 border border-gray-300 dark:border-white/15 bg-white dark:bg-[#20232a] rounded text-sm text-copel-grafite placeholder:text-copel-cinza-medio focus:border-copel-laranja transition-colors';

const vazio = { nome: '', email: '', chaveAcesso: '', senha: '', tipo: 'COPEL', empreiteira: '' };

// `usuarioLogado` trava na tela o que não se pode fazer na própria conta
// (excluir, mudar o tipo) — o backend garante as duas regras de qualquer jeito.
export default function UsuariosAdmin({ usuarioLogado }) {
  const { retomada } = useAuth();
  const [usuarios, setUsuarios] = useState([]);
  const [empreiteiras, setEmpreiteiras] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [editandoId, setEditandoId] = useState(null);
  const [form, setForm] = useState(vazio);
  // Empreiteira que o usuário em edição já tem. Se estiver inativa ela não vem
  // na lista de ativas, mas precisa aparecer no combo pra dar pra salvar.
  const [empreiteiraAtual, setEmpreiteiraAtual] = useState('');
  const [confirmandoId, setConfirmandoId] = useState(null);
  // Trava contra clique duplo ao salvar ou excluir.
  const gravandoRef = useRef(false);
  // Como o formulário estava antes de alguém mexer (vazio ou o usuário aberto).
  const formInicialRef = useRef(vazio);
  useAvisoAoSair(() => Object.keys(vazio).some((campo) => form[campo] !== formInicialRef.current[campo]));

  // Busca a lista de usuários no servidor — chamada no mount e de novo toda
  // vez que algo muda (criar/editar/excluir), pra tabela refletir o banco.
  async function carregar() {
    setCarregando(true);
    setErro('');
    try {
      setUsuarios(await listUsuarios());
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }

  // Ao abrir a tela, ou ao voltar a entrar depois de a sessão terminar: busca
  // usuários e as empreiteiras ativas (pro combo do formulário).
  useEffect(() => {
    carregar();
    listEmpreiteiras({ somenteAtivas: true }).then(setEmpreiteiras).catch(() => setEmpreiteiras([]));
  }, [retomada]);

  // EDITAR usuário (clique no lápis): guarda o id de quem tá sendo editado
  // (editandoId funciona como post-it — enquanto ele existir, handleSubmit
  // sabe que é atualização, não cadastro novo) e copia os dados atuais pros
  // campos do formulário.
  function iniciarEdicao(usuario) {
    setEditandoId(usuario.id);
    formInicialRef.current = {
      nome: usuario.nome,
      email: usuario.email || '',
      chaveAcesso: usuario.chaveAcesso || '',
      senha: '',
      tipo: usuario.tipo,
      empreiteira: usuario.empreiteira || '',
    };
    setForm(formInicialRef.current);
    setEmpreiteiraAtual(usuario.empreiteira || '');
    setErro('');
  }

  // Sai do modo edição e limpa o formulário de volta pro estado vazio
  // (usado no botão Cancelar e depois de salvar com sucesso).
  function cancelarEdicao() {
    setEditandoId(null);
    formInicialRef.current = vazio;
    setForm(vazio);
    setEmpreiteiraAtual('');
    setErro('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (gravandoRef.current) return;
    gravandoRef.current = true;
    setErro('');
    setSucesso(false);
    setEnviando(true);
    try {
      const payload = {
        nome: form.nome,
        // Vazio vai como '' mesmo: é assim que o servidor sabe que é pra apagar.
        email: form.email,
        chaveAcesso: form.chaveAcesso,
        tipo: form.tipo,
        empreiteira: form.tipo === 'EMPREITEIRA' ? form.empreiteira : undefined,
      };
      if (form.senha) payload.senha = form.senha;

      // CRIAR/ATUALIZAR usuário: manda o formulário inteiro de novo, mudou
      // campo ou não — não existe "diff" aqui. editandoId decide a rota:
      // tem id guardado = PATCH (atualizar); não tem = POST (criar), e nesse
      // caso senha vira obrigatória (na edição pode deixar em branco pra
      // manter a senha atual, olha a validação lá no backend).
      if (editandoId) {
        await updateUsuario(editandoId, payload);
      } else {
        if (!form.senha) throw new Error('Informe uma senha para o novo usuário.');
        await createUsuario(payload);
      }

      cancelarEdicao();
      setSucesso(true);
      setTimeout(() => setSucesso(false), 3000);
      await carregar();
    } catch (err) {
      setErro(err.message);
    } finally {
      gravandoRef.current = false;
      setEnviando(false);
    }
  }

  // EXCLUIR usuário: exige clicar 2x (confirmação) — primeiro clique só liga
  // confirmandoId e some sozinho depois de 3s (setTimeout); só no segundo
  // clique, com o mesmo id, é que chama deleteUsuario de verdade.
  async function handleExcluir(id) {
    if (confirmandoId !== id) {
      setConfirmandoId(id);
      setTimeout(() => setConfirmandoId((atual) => (atual === id ? null : atual)), 3000);
      return;
    }
    if (gravandoRef.current) return;
    gravandoRef.current = true;
    setErro('');
    try {
      await deleteUsuario(id);
      setConfirmandoId(null);
      if (editandoId === id) cancelarEdicao();
      await carregar();
    } catch (err) {
      setErro(err.message);
    } finally {
      gravandoRef.current = false;
    }
  }

  return (
    <div>
      <div className="pb-6 mb-8 border-b border-gray-200 dark:border-white/10">
        <h1 className="text-xl font-semibold text-copel-grafite">Usuários</h1>
        <p className="mt-1 text-sm text-copel-cinza-medio">
          Funcionários COPEL enxergam todos os alvarás. Usuários de empreiteira só veem os alvarás PARTICULAR da própria empreiteira.
        </p>
      </div>

      <div className="bg-white dark:bg-[#1e2127] border border-gray-200 dark:border-white/10 rounded-md shadow-sm p-6 sm:p-8 mb-6">
        <h2 className="text-sm font-semibold text-copel-grafite mb-4">
          {editandoId ? 'Editar usuário' : 'Novo usuário'}
        </h2>
        <form onSubmit={handleSubmit}>
          <fieldset disabled={enviando} className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
            <div>
              <label className="block mb-1.5 text-xs font-medium text-copel-cinza-medio">Nome</label>
              <input
                type="text"
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
                required
                className={inputCls}
              />
            </div>

            <div>
              <label className="block mb-1.5 text-xs font-medium text-copel-cinza-medio">Tipo</label>
              <select
                value={form.tipo}
                onChange={(e) => setForm({ ...form, tipo: e.target.value, empreiteira: '' })}
                disabled={!!editandoId && editandoId === usuarioLogado?.id}
                title={editandoId && editandoId === usuarioLogado?.id ? 'Você não pode mudar o próprio tipo' : undefined}
                className={`${inputCls} disabled:opacity-60 disabled:cursor-not-allowed`}
              >
                <option value="COPEL">COPEL (acesso total)</option>
                <option value="EMPREITEIRA">Empreiteira (acesso restrito)</option>
              </select>
            </div>

            <div>
              <label className="block mb-1.5 text-xs font-medium text-copel-cinza-medio">
                E-mail {form.tipo === 'COPEL' ? '' : '(login)'}
              </label>
              <input
                type="email"
                placeholder="nome@copel.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputCls}
              />
            </div>

            {form.tipo === 'COPEL' ? (
              <div>
                <label className="block mb-1.5 text-xs font-medium text-copel-cinza-medio">
                  Chave de acesso <span className="font-normal">(opcional)</span>
                </label>
                <input
                  type="text"
                  placeholder="Ex: C000000"
                  value={form.chaveAcesso}
                  onChange={(e) => setForm({ ...form, chaveAcesso: e.target.value })}
                  className={inputCls}
                />
              </div>
            ) : (
              <div>
                <label className="block mb-1.5 text-xs font-medium text-copel-cinza-medio">Empreiteira</label>
                <select
                  value={form.empreiteira}
                  onChange={(e) => setForm({ ...form, empreiteira: e.target.value })}
                  required
                  className={inputCls}
                >
                  <option value="">Selecione a empreiteira</option>
                  {empreiteiraAtual && !empreiteiras.some((emp) => emp.nome === empreiteiraAtual) && (
                    <option value={empreiteiraAtual}>{empreiteiraAtual} (atual, inativa)</option>
                  )}
                  {empreiteiras.map((emp) => (
                    <option key={emp._id} value={emp.nome}>{emp.nome}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block mb-1.5 text-xs font-medium text-copel-cinza-medio">
                Senha {editandoId ? <span className="font-normal">(deixe em branco para manter a atual)</span> : ''}
              </label>
              <input
                type="password"
                placeholder="••••••••"
                value={form.senha}
                onChange={(e) => setForm({ ...form, senha: e.target.value })}
                className={inputCls}
              />
            </div>

            {sucesso && (
              <div className="sm:col-span-2 flex items-center gap-2 px-3.5 py-2.5 bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 text-green-700 dark:text-green-400 rounded text-sm">
                <Check size={16} />
                Usuário salvo com sucesso!
              </div>
            )}
            {erro && (
              <div className="sm:col-span-2 flex items-center gap-2 px-3.5 py-2.5 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400 rounded text-sm">
                <AlertCircle size={16} />
                {erro}
              </div>
            )}

            <div className="sm:col-span-2 flex justify-end gap-2 border-t border-gray-100 dark:border-white/5 pt-6">
              {editandoId && (
                <button
                  type="button"
                  onClick={cancelarEdicao}
                  className="px-4 py-2.5 bg-white dark:bg-[#20232a] border border-gray-300 dark:border-white/15 text-copel-grafite text-sm font-medium rounded hover:bg-copel-cinza active:scale-[0.97] transition-all cursor-pointer"
                >
                  Cancelar
                </button>
              )}
              <button
                type="submit"
                disabled={enviando}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-copel-laranja text-white text-sm font-medium rounded hover:brightness-90 disabled:bg-gray-200 dark:disabled:bg-white/10 disabled:text-copel-cinza-medio disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <UserPlus size={16} />
                {enviando ? 'Salvando...' : editandoId ? 'Salvar alterações' : 'Adicionar usuário'}
              </button>
            </div>
          </fieldset>
        </form>
      </div>

      <div className="bg-white dark:bg-[#1e2127] border border-gray-200 dark:border-white/10 rounded-md shadow-sm overflow-hidden">
        {carregando ? (
          <div className="p-8 text-center text-sm text-copel-cinza-medio">Carregando...</div>
        ) : usuarios.length === 0 ? (
          <div className="p-8 text-center">
            <Users size={28} className="mx-auto text-gray-300 dark:text-white/15 mb-2" />
            <p className="text-sm text-copel-cinza-medio">Nenhum usuário cadastrado ainda.</p>
          </div>
        ) : (
          <ul>
            {usuarios.map((u) => (
              <li
                key={u.id}
                className="flex items-center justify-between gap-3 px-5 py-3 border-b border-gray-100 dark:border-white/5 last:border-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-copel-grafite truncate">{u.nome}</span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded shrink-0 ${
                        u.tipo === 'COPEL' ? 'bg-copel-laranja/10 text-copel-laranja' : 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-400'
                      }`}
                    >
                      {u.tipo === 'COPEL' ? 'COPEL' : u.empreiteira}
                    </span>
                  </div>
                  <p className="text-xs text-copel-cinza-medio truncate">
                    {[u.email, u.chaveAcesso].filter(Boolean).join(' · ') || '—'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => iniciarEdicao(u)}
                    disabled={enviando}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-[#20232a] border border-gray-300 dark:border-white/15 text-copel-grafite text-xs font-medium rounded hover:bg-copel-cinza active:scale-[0.97] transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Pencil size={13} />
                    Editar
                  </button>
                  <button
                    onClick={() => handleExcluir(u.id)}
                    disabled={u.id === usuarioLogado?.id}
                    title={u.id === usuarioLogado?.id ? 'Você não pode excluir o próprio usuário' : undefined}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded active:scale-[0.97] transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      confirmandoId === u.id
                        ? 'bg-red-600 text-white hover:bg-red-700'
                        : 'bg-white dark:bg-[#20232a] border border-gray-300 dark:border-white/15 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10'
                    }`}
                  >
                    {confirmandoId === u.id ? (
                      <>
                        <Check size={13} />
                        Confirmar?
                      </>
                    ) : (
                      <>
                        <Trash2 size={13} />
                        Excluir
                      </>
                    )}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
