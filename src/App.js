import { useState, useEffect } from "react";
import { db } from "./firebase";
import { ref, set, onValue, update, push, get } from "firebase/database";
import {
  ANTIBIOTICOS, SINDROMES, BACTERIAS, CLASS_COLORS, ATTR_LABELS,
  shuffle, gerarMaoBacteria, calcularPontuacao, getTitulo
} from "./gameData";

// ============================================================
// HELPERS UI
// ============================================================
function Stars({ val, color = "#FFD700" }) {
  return (
    <span>
      {[0,1,2].map(i => (
        <span key={i} style={{ color: i < val ? color : "#333", fontSize: 12 }}>★</span>
      ))}
    </span>
  );
}

function gerarCodigoSala() {
  return Math.random().toString(36).substring(2, 7).toUpperCase();
}

// ============================================================
// APP
// ============================================================
export default function App() {
  const [tela, setTela] = useState("lobby"); // lobby | sala | jogo | resultado
  const [codigoSala, setCodigoSala] = useState("");
  const [inputCodigo, setInputCodigo] = useState("");
  const [nomeJogador, setNomeJogador] = useState("");
  const [meuId, setMeuId] = useState(null);
  const [sala, setSala] = useState(null);
  const [erro, setErro] = useState("");

  // estado local do turno
  const [step, setStep] = useState("sind");
  const [handAtb, setHandAtb] = useState([]);
  const [handSind, setHandSind] = useState([]);
  const [handBact, setHandBact] = useState([]);
  const [deckAtb, setDeckAtb] = useState([]);
  const [deckSind, setDeckSind] = useState([]);
  const [selectedSind, setSelectedSind] = useState(null);
  const [selectedBact, setSelectedBact] = useState(null);
  const [selectedAtbs, setSelectedAtbs] = useState([]);
  const [swapAtbUsed, setSwapAtbUsed] = useState(false);
  const [swapSindUsed, setSwapSindUsed] = useState(false);
  const [swapMode, setSwapMode] = useState(null);
  const [swapHandIdx, setSwapHandIdx] = useState(null);
  const [showDetail, setShowDetail] = useState(null);
  const [jaJogou, setJaJogou] = useState(false);

  // escuta sala em tempo real
  useEffect(() => {
    if (!codigoSala) return;
    const salaRef = ref(db, `salas/${codigoSala}`);
    const unsub = onValue(salaRef, snap => {
      if (snap.exists()) {
        setSala(snap.val());
      }
    });
    return () => unsub();
  }, [codigoSala]);

  // detecta novo round
  useEffect(() => {
    if (!sala) return;
    const round = sala.round || 1;
    const jaJogouEsteRound = sala.jogadas && sala.jogadas[round] && sala.jogadas[round][meuId];
    setJaJogou(!!jaJogouEsteRound);
    if (!jaJogouEsteRound && tela === "jogo") {
      dealHands();
    }
  }, [sala?.round]);

  function dealHands() {
    const atbDeck = shuffle(ANTIBIOTICOS);
    const sindDeck = shuffle(SINDROMES);
    setHandAtb(atbDeck.slice(0, 5));
    setHandSind(sindDeck.slice(0, 3));
    setDeckAtb(atbDeck.slice(5));
    setDeckSind(sindDeck.slice(3));
    setHandBact([]);
    setSelectedSind(null);
    setSelectedBact(null);
    setSelectedAtbs([]);
    setSwapAtbUsed(false);
    setSwapSindUsed(false);
    setSwapMode(null);
    setSwapHandIdx(null);
    setStep("sind");
  }

  // ---- CRIAR SALA ----
  async function criarSala() {
    if (!nomeJogador.trim()) { setErro("Digite seu nome!"); return; }
    const codigo = gerarCodigoSala();
    const id = push(ref(db, "ids")).key;
    setMeuId(id);
    await set(ref(db, `salas/${codigo}`), {
      codigo,
      status: "aguardando",
      round: 1,
      dono: id,
      jogadores: { [id]: { nome: nomeJogador.trim(), pontos: 0, pronto: false } },
    });
    setCodigoSala(codigo);
    setTela("sala");
    dealHands();
  }

  // ---- ENTRAR NA SALA ----
  async function entrarSala() {
    if (!nomeJogador.trim()) { setErro("Digite seu nome!"); return; }
    if (!inputCodigo.trim()) { setErro("Digite o código da sala!"); return; }
    const codigo = inputCodigo.trim().toUpperCase();
    const snap = await get(ref(db, `salas/${codigo}`));
    if (!snap.exists()) { setErro("Sala não encontrada!"); return; }
    const id = push(ref(db, "ids")).key;
    setMeuId(id);
    await update(ref(db, `salas/${codigo}/jogadores`), {
      [id]: { nome: nomeJogador.trim(), pontos: 0, pronto: false }
    });
    setCodigoSala(codigo);
    setTela("sala");
    dealHands();
  }

  // ---- INICIAR JOGO (dono) ----
  async function iniciarJogo() {
    await update(ref(db, `salas/${codigoSala}`), { status: "jogando" });
    setTela("jogo");
    dealHands();
  }

  // ---- CONFIRMAR JOGADA ----
  async function confirmarTratamento() {
    if (selectedAtbs.length === 0) return;
    const { pontos, detalhes } = calcularPontuacao(selectedSind, selectedBact, selectedAtbs);
    const round = sala.round || 1;

    // salva jogada
    await update(ref(db, `salas/${codigoSala}/jogadas/${round}/${meuId}`), {
      pontos,
      detalhes,
      sindrome: selectedSind.nome,
      bactéria: selectedBact?.nome || "",
      antibioticos: selectedAtbs.map(a => a.nome),
    });

    // atualiza pontuação total
    const pontosAtual = sala.jogadores[meuId].pontos || 0;
    await update(ref(db, `salas/${codigoSala}/jogadores/${meuId}`), {
      pontos: pontosAtual + pontos,
      pronto: true,
    });

    setJaJogou(true);
  }

  // ---- PRÓXIMO ROUND (dono) ----
  async function proximoRound() {
    const novoRound = (sala.round || 1) + 1;
    // reset pronto de todos
    const updates = {};
    Object.keys(sala.jogadores).forEach(id => {
      updates[`salas/${codigoSala}/jogadores/${id}/pronto`] = false;
    });
    updates[`salas/${codigoSala}/round`] = novoRound;
    await update(ref(db), updates);
    setJaJogou(false);
    dealHands();
  }

  // ---- ENCERRAR JOGO (dono) ----
  async function encerrarJogo() {
    await update(ref(db, `salas/${codigoSala}`), { status: "encerrado" });
  }

  // ---- NOVO JOGO ----
  async function novoJogo() {
    const updates = {};
    Object.keys(sala.jogadores).forEach(id => {
      updates[`salas/${codigoSala}/jogadores/${id}/pontos`] = 0;
      updates[`salas/${codigoSala}/jogadores/${id}/pronto`] = false;
    });
    updates[`salas/${codigoSala}/round`] = 1;
    updates[`salas/${codigoSala}/jogadas`] = null;
    updates[`salas/${codigoSala}/status`] = "jogando";
    await update(ref(db), updates);
    setJaJogou(false);
    dealHands();
  }
  function iniciarTroca(tipo) {
    if (tipo === "atb" && swapAtbUsed) return;
    if (tipo === "sind" && (swapSindUsed || step !== "sind")) return;
    setSwapMode(tipo);
    setSwapHandIdx(null);
  }

  function confirmarTroca() {
    if (swapHandIdx === null) return;
    if (swapMode === "atb") {
      if (!deckAtb.length) return;
      const newHand = [...handAtb];
      newHand[swapHandIdx] = deckAtb[0];
      setHandAtb(newHand);
      setDeckAtb(deckAtb.slice(1));
      setSelectedAtbs(prev => prev.filter(a => a.id !== handAtb[swapHandIdx]?.id));
      setSwapAtbUsed(true);
    } else {
      if (!deckSind.length) return;
      const newHand = [...handSind];
      newHand[swapHandIdx] = deckSind[0];
      setHandSind(newHand);
      setDeckSind(deckSind.slice(1));
      if (selectedSind?.id === handSind[swapHandIdx]?.id) setSelectedSind(null);
      setSwapSindUsed(true);
    }
    setSwapMode(null);
    setSwapHandIdx(null);
  }

  // ============================================================
  // TELA RESULTADO FINAL
  // ============================================================
  if (sala?.status === "encerrado") {
    const jogadores = sala?.jogadores ? Object.entries(sala.jogadores) : [];
    const ordenados = [...jogadores].sort((a,b) => (b[1].pontos||0)-(a[1].pontos||0));
    const maxPts = Math.max(...ordenados.map(([,j]) => j.pontos||0));
    const vencedores = ordenados.filter(([,j]) => (j.pontos||0) === maxPts);
    const empate = vencedores.length > 1;
    const sou_dono = sala?.dono === meuId;
    const medals = ["🥇","🥈","🥉"];

    return (
      <div style={{ ...s.page, justifyContent:"flex-start", paddingTop:40 }}>
        <div style={{ fontSize:64, marginBottom:8 }}>{empate?"🤝":"🏆"}</div>
        <h1 style={{ ...s.titulo, fontSize:26, marginBottom:4 }}>
          {empate ? "Empate!" : `${vencedores[0][1].nome} vence!`}
        </h1>
        <div style={{ color:"#9fa8da", fontSize:13, marginBottom:28 }}>
          {sala.round} round{sala.round>1?"s":""} jogados
        </div>

        {/* pódio */}
        <div style={{ width:"100%", maxWidth:400, marginBottom:20 }}>
          {ordenados.map(([id, j], idx) => {
            const isVencedor = (j.pontos||0) === maxPts;
            const sou_eu = id === meuId;
            return (
              <div key={id} style={{
                background: isVencedor ? "linear-gradient(135deg,#1a237e,#283593)" : "#0d1b2e",
                border: `2px solid ${isVencedor ? "#7986cb" : "#1e3a5f"}`,
                borderRadius: 14, padding: "14px 18px", marginBottom: 10,
                display: "flex", justifyContent:"space-between", alignItems:"center",
                boxShadow: isVencedor ? "0 0 20px #7986cb44" : "none",
                transform: isVencedor ? "scale(1.02)" : "scale(1)",
              }}>
                <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                  <span style={{ fontSize:24 }}>{medals[idx] || `${idx+1}.`}</span>
                  <div>
                    <div style={{ fontWeight:700, fontSize:15, color: sou_eu?"#fff":"#b0bec5" }}>
                      {j.nome} {sou_eu && <span style={{fontSize:11,color:"#9fa8da"}}>(você)</span>}
                    </div>
                    <div style={{ fontSize:11, color:"#9fa8da" }}>{getTitulo(j.pontos||0)}</div>
                  </div>
                </div>
                <div style={{ fontSize:32, fontWeight:900, color:"#ffd700" }}>{j.pontos||0}</div>
              </div>
            );
          })}
        </div>

        {/* histórico de rounds */}
        {sala.jogadas && (
          <div style={{ ...s.card, marginBottom:20, width:"100%", maxWidth:400 }}>
            <div style={{ color:"#7986cb", fontWeight:700, marginBottom:10 }}>📋 Histórico por Round</div>
            {Object.entries(sala.jogadas).map(([roundNum, jogadasRound]) => {
              const melhorRound = Math.max(...Object.values(jogadasRound).map(x=>x.pontos||0));
              return (
                <div key={roundNum} style={{ marginBottom:10 }}>
                  <div style={{ color:"#9fa8da", fontSize:11, fontWeight:700, marginBottom:4 }}>Round {roundNum}</div>
                  {Object.entries(jogadasRound).map(([jid, jogada]) => (
                    <div key={jid} style={{ display:"flex", justifyContent:"space-between", fontSize:11, marginBottom:3 }}>
                      <span style={{ color: jid===meuId?"#fff":"#b0bec5" }}>
                        {sala.jogadores[jid]?.nome}: {jogada.sindrome}
                      </span>
                      <span style={{ color: jogada.pontos>=0?"#66bb6a":"#ef5350", fontWeight:700 }}>
                        {jogada.pontos>=0?"+":""}{jogada.pontos}
                        {jogada.pontos === melhorRound ? " 🏅" : ""}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}

        {sou_dono && (
          <button onClick={novoJogo} style={{ ...s.btn, background:"linear-gradient(135deg,#1b5e20,#2e7d32)", marginBottom:10 }}>
            🔄 Jogar Novamente
          </button>
        )}
        <button onClick={() => { setTela("lobby"); setCodigoSala(""); setSala(null); setMeuId(null); }}
          style={{ ...s.btn, background:"linear-gradient(135deg,#1a237e,#283593)" }}>
          🏠 Menu Principal
        </button>
      </div>
    );
  }

  // ============================================================
  // TELA LOBBY
  // ============================================================
  if (tela === "lobby") return (
    <div style={s.page}>
      <div style={{ fontSize: 56, marginBottom: 8 }}>🧫</div>
      <h1 style={s.titulo}>AntiBióticos</h1>
      <div style={s.subtitulo}>Emily in Bugland 🐛</div>

      {erro && <div style={s.erro}>{erro}</div>}

      <input
        placeholder="Seu nome"
        value={nomeJogador}
        onChange={e => setNomeJogador(e.target.value)}
        style={s.input}
      />

      <button onClick={criarSala} style={{ ...s.btn, background: "linear-gradient(135deg,#3949ab,#1565c0)", marginBottom: 12 }}>
        🏠 Criar Sala
      </button>

      <div style={s.separador}>— ou —</div>

      <input
        placeholder="Código da sala (ex: AB3XY)"
        value={inputCodigo}
        onChange={e => setInputCodigo(e.target.value.toUpperCase())}
        style={{ ...s.input, letterSpacing: 4, textAlign: "center" }}
        maxLength={5}
      />
      <button onClick={entrarSala} style={{ ...s.btn, background: "linear-gradient(135deg,#1b5e20,#2e7d32)" }}>
        🚪 Entrar na Sala
      </button>

      <div style={s.regras}>
        <div style={{ color: "#7986cb", fontWeight: 700, marginBottom: 8 }}>📋 Como Jogar</div>
        <div>1️⃣ Escolha a síndrome clínica</div>
        <div>2️⃣ Identifique o agente típico</div>
        <div>3️⃣ Escolha o antibiótico ideal</div>
        <div style={{ marginTop: 8, color: "#78909c" }}>Agente típico +2 | Possível +1 | Errado -1</div>
        <div style={{ color: "#78909c" }}>1ª linha +3 | Cobre +2 | Alternativo +1</div>
        <div style={{ color: "#78909c" }}>Errado -1 | Errado+Tóxico -3 | Gestante -2</div>
      </div>
    </div>
  );

  // ============================================================
  // TELA SALA (aguardando)
  // ============================================================
  if (tela === "sala") {
    const jogadores = sala?.jogadores ? Object.entries(sala.jogadores) : [];
    const sou_dono = sala?.dono === meuId;

    return (
      <div style={s.page}>
        <div style={{ fontSize: 40 }}>🏥</div>
        <h2 style={s.titulo}>Sala de Espera</h2>
        <div style={{ background: "#1a237e", borderRadius: 12, padding: "12px 24px", marginBottom: 20, textAlign: "center" }}>
          <div style={{ fontSize: 11, color: "#9fa8da" }}>Código da sala — compartilhe!</div>
          <div style={{ fontSize: 36, fontWeight: 900, letterSpacing: 6, color: "#ffd700" }}>{codigoSala}</div>
        </div>

        <div style={s.card}>
          <div style={{ color: "#7986cb", fontWeight: 700, marginBottom: 8 }}>👥 Jogadores ({jogadores.length})</div>
          {jogadores.map(([id, j]) => (
            <div key={id} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#66bb6a" }} />
              <span style={{ fontWeight: id === meuId ? 700 : 400 }}>{j.nome}</span>
              {id === sala.dono && <span style={{ fontSize: 10, color: "#ffd700" }}>👑 dono</span>}
              {id === meuId && <span style={{ fontSize: 10, color: "#9fa8da" }}>(você)</span>}
            </div>
          ))}
        </div>

        {sou_dono && jogadores.length >= 2 && (
          <button onClick={iniciarJogo} style={{ ...s.btn, background: "linear-gradient(135deg,#1b5e20,#2e7d32)", marginTop: 16 }}>
            🎮 Iniciar Jogo ({jogadores.length} jogadores)
          </button>
        )}
        {sou_dono && jogadores.length < 2 && (
          <div style={{ color: "#9fa8da", fontSize: 12, marginTop: 12 }}>Aguardando mais jogadores...</div>
        )}
        {!sou_dono && (
          <div style={{ color: "#9fa8da", fontSize: 12, marginTop: 12 }}>⏳ Aguardando o dono iniciar...</div>
        )}

        {sala?.status === "jogando" && (
          <button onClick={() => setTela("jogo")} style={{ ...s.btn, background: "linear-gradient(135deg,#e65100,#bf360c)", marginTop: 16 }}>
            ▶️ Entrar no Jogo
          </button>
        )}
      </div>
    );
  }

  // ============================================================
  // TELA JOGO
  // ============================================================
  if (tela === "jogo") {
    const jogadores = sala?.jogadores ? Object.entries(sala.jogadores) : [];
    const round = sala?.round || 1;
    const jogadas = sala?.jogadas?.[round] || {};
    const totalJogadores = jogadores.length;
    const prontos = jogadores.filter(([id]) => jogadas[id]).length;
    const todosprontos = prontos === totalJogadores;
    const sou_dono = sala?.dono === meuId;
    const stepNum = { sind: 1, bact: 2, atb: 3 };

    if (jaJogou) {
      const jogadoresOrdenados = [...jogadores].sort((a,b) => (b[1].pontos||0)-(a[1].pontos||0));
      const maxPtsRound = Math.max(...jogadores.map(([,j]) => jogadas[j.id]?.pontos || (jogadas[Object.keys(jogadas).find(k=>sala.jogadores[k]?.nome===j.nome)]?.pontos||0)));
      const maxPtsTotal = Math.max(...jogadores.map(([,j]) => j.pontos||0));
      const vencedoresRound = jogadores.filter(([id]) => jogadas[id] && jogadas[id].pontos === Math.max(...Object.values(jogadas).map(x=>x.pontos||0)));

      // tela de espera enquanto nem todos jogaram
      if (!todosprontos) return (
        <div style={s.page}>
          <div style={{ fontSize: 48 }}>⏳</div>
          <h2 style={{ color: "#7986cb", marginBottom: 8 }}>Aguardando...</h2>
          <div style={{ color: "#9fa8da", fontSize: 13, marginBottom: 20 }}>
            {prontos}/{totalJogadores} jogadores terminaram
          </div>
          <div style={s.card}>
            <div style={{ color: "#7986cb", fontWeight: 700, marginBottom: 8 }}>📊 Round {round}</div>
            {jogadoresOrdenados.map(([id, j]) => (
              <div key={id} style={{ display:"flex", justifyContent:"space-between", marginBottom:6, alignItems:"center" }}>
                <span style={{ color: id===meuId?"#fff":"#b0bec5" }}>{j.nome} {id===meuId?"(você)":""}</span>
                <div style={{ display:"flex", gap:8, alignItems:"center" }}>
                  <span style={{ color:"#ffd700", fontWeight:700 }}>{j.pontos||0} pts</span>
                  {jogadas[id] ? <span style={{color:"#66bb6a",fontSize:16}}>✓</span> : <span style={{color:"#546e7a",fontSize:16}}>⏳</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      );

      // tela de resultado do round — todos jogaram
      return (
        <div style={{ ...s.page, justifyContent: "flex-start", paddingTop: 32, overflowY: "auto" }}>

          {/* vencedor do round */}
          <div style={{ fontSize: 52, marginBottom: 4 }}>🏆</div>
          <h2 style={{ color: "#ffd700", fontSize: 22, fontWeight: 900, marginBottom: 2, textAlign:"center" }}>
            Round {round} — Resultado
          </h2>
          {vencedoresRound.length === 1 ? (
            <div style={{ color: "#66bb6a", fontSize: 14, marginBottom: 20 }}>
              🥇 <b>{sala.jogadores[vencedoresRound[0][0]]?.nome}</b> venceu o round!
            </div>
          ) : (
            <div style={{ color: "#ffa726", fontSize: 13, marginBottom: 20 }}>
              🤝 Empate no round entre {vencedoresRound.map(([id]) => sala.jogadores[id]?.nome).join(" e ")}
            </div>
          )}

          {/* placar do round */}
          <div style={{ ...s.card, marginBottom: 12, width: "100%", maxWidth: 400 }}>
            <div style={{ color: "#7986cb", fontWeight: 700, marginBottom: 10 }}>📊 Pontuação do Round {round}</div>
            {jogadoresOrdenados.map(([id, j], idx) => {
              const jogada = jogadas[id];
              const ptsRound = jogada?.pontos || 0;
              return (
                <div key={id} style={{ marginBottom: 12 }}>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom: 4 }}>
                    <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                      <span style={{ fontSize:14 }}>{idx===0?"🥇":idx===1?"🥈":idx===2?"🥉":"  "}</span>
                      <span style={{ fontWeight: id===meuId?700:400, color: id===meuId?"#fff":"#b0bec5" }}>
                        {j.nome} {id===meuId?"(você)":""}
                      </span>
                    </div>
                    <div style={{ display:"flex", gap:8, alignItems:"center" }}>
                      <span style={{ fontSize:11, color: ptsRound>=0?"#66bb6a":"#ef5350", fontWeight:700 }}>
                        {ptsRound>=0?"+":""}{ptsRound} neste round
                      </span>
                      <span style={{ color:"#ffd700", fontWeight:900, fontSize:16 }}>{j.pontos||0}</span>
                    </div>
                  </div>
                  {/* detalhes da jogada */}
                  {jogada && (
                    <div style={{ background:"#1a2744", borderRadius:8, padding:"6px 10px", fontSize:10 }}>
                      <div style={{ color:"#9fa8da", marginBottom:3 }}>
                        <b style={{color:"#7986cb"}}>{jogada.sindrome}</b> → <i>{jogada.bactéria}</i> → {jogada.antibioticos?.join(" + ")}
                      </div>
                      {jogada.detalhes?.map((d,i) => (
                        <div key={i} style={{ color: d.color }}>{d.msg} <b>{d.pts>0?"+":""}{d.pts}</b></div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* botões — dono decide */}
          {sou_dono && (
            <div style={{ display:"flex", flexDirection:"column", gap:10, width:"100%", maxWidth:400 }}>
              <button onClick={proximoRound} style={{ ...s.btn, background:"linear-gradient(135deg,#1565c0,#283593)" }}>
                ➡️ Próximo Round
              </button>
              <button onClick={encerrarJogo} style={{ ...s.btn, background:"linear-gradient(135deg,#b71c1c,#c62828)" }}>
                🏁 Encerrar Jogo
              </button>
            </div>
          )}
          {!sou_dono && (
            <div style={{ color:"#9fa8da", fontSize:12, marginTop:8, textAlign:"center" }}>
              Aguardando o dono decidir...
            </div>
          )}
        </div>
      );
    }

    // tela de jogo ativo
    return (
      <div style={{ minHeight:"100vh", background:"linear-gradient(160deg,#0a0e1a,#0d1b2e)", fontFamily:"system-ui,sans-serif", color:"#e8eaf6", padding:"12px 10px 24px" }}>

        {/* header */}
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:10 }}>
          <div>
            <div style={{ fontSize:10, color:"#9fa8da" }}>Round {round} · Passo {stepNum[step]}/3</div>
            <div style={{ fontSize:14, fontWeight:700, color:"#7986cb" }}>
              {sala?.jogadores?.[meuId]?.nome}
            </div>
          </div>
          <div style={{ display:"flex", gap:6, flexWrap:"wrap", justifyContent:"flex-end" }}>
            {jogadores.sort((a,b)=>(b[1].pontos||0)-(a[1].pontos||0)).map(([id,j]) => (
              <div key={id} style={{ textAlign:"center", background:id===meuId?"#1a237e":"#0d1b2e", border:`1px solid ${id===meuId?"#7986cb":"#1e3a5f"}`, borderRadius:8, padding:"3px 8px" }}>
                <div style={{ fontSize:9, color:"#9fa8da", maxWidth:60, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{j.nome}</div>
                <div style={{ fontSize:14, fontWeight:700, color:"#ffd700" }}>{j.pontos||0}</div>
              </div>
            ))}
          </div>
        </div>

        {/* progresso */}
        <div style={{ display:"flex", gap:4, marginBottom:14 }}>
          {[1,2,3].map(n => (
            <div key={n} style={{ flex:1, height:4, borderRadius:2, background:stepNum[step]>=n?"#7986cb":"#1e3a5f" }} />
          ))}
        </div>

        <div style={{ fontSize:13, fontWeight:700, color:"#7986cb", marginBottom:10 }}>
          {step==="sind" && "1. Escolha a Síndrome"}
          {step==="bact" && "2. Qual o Agente Típico?"}
          {step==="atb" && "3. Escolha o Antibiótico"}
        </div>

        {/* STEP 1 — SÍNDROME */}
        {step === "sind" && (
          <>
            {(!swapAtbUsed || !swapSindUsed) && !swapMode && (
              <div style={{ display:"flex", gap:6, marginBottom:10 }}>
                {!swapAtbUsed && <button onClick={()=>iniciarTroca("atb")} style={s.btnSwap}>🔄 Trocar ATB</button>}
                {!swapSindUsed && <button onClick={()=>iniciarTroca("sind")} style={s.btnSwap}>🔄 Trocar Síndrome</button>}
              </div>
            )}
            {swapMode && (
              <div style={{ background:"#1a2744", border:"1px solid #ffa726", borderRadius:10, padding:10, marginBottom:10 }}>
                <div style={{ fontSize:11, color:"#ffa726", marginBottom:6 }}>
                  Carta do baralho: <b style={{color:"#fff"}}>{swapMode==="atb"?deckAtb[0]?.nome:deckSind[0]?.nome}</b>
                </div>
                <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:8 }}>
                  {(swapMode==="atb"?handAtb:handSind).map((c,i)=>(
                    <button key={i} onClick={()=>setSwapHandIdx(i)} style={{ background:swapHandIdx===i?"#283593":"#0d1b2e", border:`1px solid ${swapHandIdx===i?"#7986cb":"#1e3a5f"}`, borderRadius:6, color:"#e8eaf6", fontSize:10, padding:"4px 8px", cursor:"pointer" }}>{c.nome}</button>
                  ))}
                </div>
                <div style={{ display:"flex", gap:8 }}>
                  <button onClick={confirmarTroca} disabled={swapHandIdx===null} style={{ ...s.btnSwap, borderColor:"#3949ab", color:swapHandIdx!==null?"#fff":"#546e7a" }}>✅ OK</button>
                  <button onClick={()=>{setSwapMode(null);setSwapHandIdx(null);}} style={s.btnSwap}>Cancelar</button>
                </div>
              </div>
            )}

            <div style={{ display:"flex", gap:10, justifyContent:"center", flexWrap:"wrap", marginBottom:16 }}>
              {handSind.map(s2 => (
                <div key={s2.id} onClick={()=>setSelectedSind(s2)} style={{
                  background: selectedSind?.id===s2.id?"linear-gradient(135deg,#1a237e,#283593)":"linear-gradient(135deg,#0d1117,#1a1f2e)",
                  border:`2px solid ${selectedSind?.id===s2.id?"#7986cb":"#1e2a3a"}`,
                  borderRadius:14, padding:"14px 10px", cursor:"pointer",
                  transform:selectedSind?.id===s2.id?"scale(1.04)":"scale(1)",
                  transition:"all 0.2s", width:115, textAlign:"center",
                  boxShadow:selectedSind?.id===s2.id?"0 0 14px #7986cb66":"0 2px 8px #0006"
                }}>
                  <div style={{fontSize:28}}>{s2.icone}</div>
                  <div style={{fontWeight:700,fontSize:11,lineHeight:1.3,marginTop:4}}>{s2.nome}</div>
                  {s2.gestante && <div style={{fontSize:13,marginTop:4}}>🤰</div>}
                </div>
              ))}
            </div>
            <button onClick={()=>{if(selectedSind){setHandBact(gerarMaoBacteria(selectedSind));setStep("bact");}}} disabled={!selectedSind}
              style={{...s.btn, background:selectedSind?"linear-gradient(135deg,#1a237e,#283593)":"#1a2744", color:selectedSind?"#fff":"#546e7a"}}>
              Próximo →
            </button>
          </>
        )}

        {/* STEP 2 — BACTÉRIA */}
        {step === "bact" && (
          <>
            <div style={{...s.card, marginBottom:10, fontSize:11}}>
              Síndrome: <b style={{color:"#7986cb"}}>{selectedSind?.nome}</b>
            </div>
            <div style={{color:"#b0bec5",fontSize:11,marginBottom:10}}>Qual o agente típico desta síndrome?</div>
            <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:16}}>
              {handBact.map(b=>(
                <div key={b.id} onClick={()=>setSelectedBact(b)} style={{
                  background:selectedBact?.id===b.id?"linear-gradient(135deg,#1a2e1a,#2e3e2e)":"#0d1b2e",
                  border:`2px solid ${selectedBact?.id===b.id?"#66bb6a":"#1e3a5f"}`,
                  borderRadius:10, padding:"10px 14px", cursor:"pointer",
                  display:"flex", alignItems:"center", gap:10,
                  transition:"all 0.2s"
                }}>
                  <div style={{fontSize:22}}>{b.icone}</div>
                  <div>
                    <div style={{fontWeight:700,fontSize:12}}><i>{b.nome}</i></div>
                    <div style={{fontSize:10,color:"#9fa8da"}}>{b.grupo}</div>
                  </div>
                  {selectedBact?.id===b.id && <div style={{marginLeft:"auto",color:"#66bb6a",fontSize:18}}>✓</div>}
                </div>
              ))}
            </div>
            <button onClick={()=>{if(selectedBact)setStep("atb");}} disabled={!selectedBact}
              style={{...s.btn, background:selectedBact?"linear-gradient(135deg,#1b3a1b,#2e7d32)":"#1a2744", color:selectedBact?"#fff":"#546e7a"}}>
              Próximo →
            </button>
          </>
        )}

        {/* STEP 3 — ANTIBIÓTICO */}
        {step === "atb" && (
          <>
            <div style={{...s.card, marginBottom:10, fontSize:11}}>
              <span style={{color:"#9fa8da"}}>Síndrome: </span><b style={{color:"#7986cb"}}>{selectedSind?.nome}</b>
              <span style={{color:"#9fa8da"}}> · Agente: </span><b style={{color:"#66bb6a"}}><i>{selectedBact?.nome}</i></b>
            </div>

            {!swapAtbUsed && !swapMode && (
              <button onClick={()=>iniciarTroca("atb")} style={{...s.btnSwap, marginBottom:10}}>🔄 Trocar um ATB</button>
            )}
            {swapMode==="atb" && (
              <div style={{background:"#1a2744",border:"1px solid #ffa726",borderRadius:10,padding:10,marginBottom:10}}>
                <div style={{fontSize:11,color:"#ffa726",marginBottom:6}}>Carta do baralho: <b style={{color:"#fff"}}>{deckAtb[0]?.nome}</b></div>
                <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:8}}>
                  {handAtb.map((c,i)=>(
                    <button key={i} onClick={()=>setSwapHandIdx(i)} style={{background:swapHandIdx===i?"#283593":"#0d1b2e",border:`1px solid ${swapHandIdx===i?"#7986cb":"#1e3a5f"}`,borderRadius:6,color:"#e8eaf6",fontSize:10,padding:"4px 8px",cursor:"pointer"}}>{c.nome}</button>
                  ))}
                </div>
                <div style={{display:"flex",gap:8}}>
                  <button onClick={confirmarTroca} disabled={swapHandIdx===null} style={{...s.btnSwap,borderColor:"#3949ab"}}>✅ OK</button>
                  <button onClick={()=>{setSwapMode(null);setSwapHandIdx(null);}} style={s.btnSwap}>Cancelar</button>
                </div>
              </div>
            )}

            <div style={{display:"flex",gap:8,overflowX:"auto",paddingBottom:8,marginBottom:14}}>
              {handAtb.map(a=>{
                const sel = !!selectedAtbs.find(x=>x.id===a.id);
                const disabled = selectedAtbs.length>=2 && !sel;
                const bg = CLASS_COLORS[a.classe]||"#333";
                return (
                  <div key={a.id} style={{position:"relative",flexShrink:0}}>
                    <div onClick={disabled?undefined:()=>{
                      if(sel) setSelectedAtbs(prev=>prev.filter(x=>x.id!==a.id));
                      else if(selectedAtbs.length<2) setSelectedAtbs(prev=>[...prev,a]);
                    }} style={{
                      background:sel?`linear-gradient(135deg,${bg},${bg}cc)`:`linear-gradient(135deg,${bg}99,${bg}55)`,
                      border:`2px solid ${sel?"#fff":"transparent"}`,
                      borderRadius:12, padding:"10px 8px", cursor:disabled?"default":"pointer",
                      opacity:disabled?0.4:1, transform:sel?"scale(1.04)":"scale(1)",
                      transition:"all 0.2s", width:100,
                      color:a.classe==="Luz"?"#222":"#fff",
                      boxShadow:sel?"0 0 14px #fff6":"0 2px 6px #0006"
                    }}>
                      <div style={{fontSize:18,textAlign:"center"}}>{a.icone}</div>
                      <div style={{fontWeight:700,fontSize:10,textAlign:"center",lineHeight:1.2,marginTop:2}}>{a.nome}</div>
                      <div style={{fontSize:9,textAlign:"center",opacity:0.7,marginTop:2}}>{a.classe}</div>
                    </div>
                    <button onClick={()=>setShowDetail(showDetail?.id===a.id?null:a)} style={{position:"absolute",top:3,right:3,background:"#fff2",border:"none",borderRadius:4,color:"#fff",fontSize:8,padding:"2px 4px",cursor:"pointer"}}>ℹ️</button>
                  </div>
                );
              })}
            </div>

            {showDetail && (
              <div style={{...s.card, marginBottom:12}}>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:8}}>
                  <b style={{color:"#7986cb"}}>{showDetail.nome}</b>
                  <button onClick={()=>setShowDetail(null)} style={{background:"none",border:"none",color:"#9fa8da",cursor:"pointer",fontSize:16}}>✕</button>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:4}}>
                  {ATTR_LABELS.map(a=>(
                    <div key={a.key} style={{display:"flex",justifyContent:"space-between",alignItems:"center",background:"#1a2744",borderRadius:6,padding:"3px 8px"}}>
                      <span style={{fontSize:9,color:a.color}}>{a.label}</span>
                      <Stars val={showDetail[a.key]} color={a.key==="toxicidade"?"#ef5350":a.key==="gestacao"?"#f48fb1":"#FFD700"} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedAtbs.length>0 && (
              <div style={{fontSize:11,color:"#7986cb",marginBottom:10}}>
                Selecionado: <b>{selectedAtbs.map(a=>a.nome).join(" + ")}</b>
              </div>
            )}

            <button onClick={confirmarTratamento} disabled={selectedAtbs.length===0}
              style={{...s.btn, background:selectedAtbs.length>0?"linear-gradient(135deg,#1b5e20,#2e7d32)":"#1a2744", color:selectedAtbs.length>0?"#fff":"#546e7a"}}>
              💊 Confirmar Tratamento
            </button>
          </>
        )}
      </div>
    );
  }

  return null;
}

// ============================================================
// ESTILOS
// ============================================================
const s = {
  page: {
    minHeight: "100vh",
    background: "linear-gradient(160deg,#0a0e1a,#0d1b2e)",
    display: "flex", flexDirection: "column", alignItems: "center",
    justifyContent: "center", fontFamily: "system-ui,sans-serif",
    color: "#e8eaf6", padding: 24,
  },
  titulo: {
    fontSize: 28, fontWeight: 900,
    background: "linear-gradient(90deg,#7986cb,#4fc3f7)",
    WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
    margin: "4px 0 4px", textAlign: "center",
  },
  subtitulo: { color: "#9fa8da", fontSize: 13, marginBottom: 24 },
  input: {
    width: "100%", maxWidth: 360, background: "#0d1b2e",
    border: "1px solid #1e3a5f", borderRadius: 10,
    color: "#e8eaf6", fontSize: 14, padding: "10px 14px",
    marginBottom: 12, outline: "none",
  },
  btn: {
    width: "100%", maxWidth: 360, padding: 14, border: "none",
    borderRadius: 12, fontSize: 15, fontWeight: 700, cursor: "pointer",
    color: "#fff",
  },
  btnSwap: {
    flex: 1, background: "#1a2744", border: "1px solid #1e3a5f",
    borderRadius: 8, color: "#9fa8da", fontSize: 10, padding: "5px 10px", cursor: "pointer",
  },
  card: {
    width: "100%", maxWidth: 400, background: "#0d1b2e",
    border: "1px solid #1e3a5f", borderRadius: 12, padding: "12px 16px",
  },
  separador: { color: "#546e7a", fontSize: 12, margin: "4px 0 12px" },
  erro: {
    background: "#b71c1c22", border: "1px solid #ef5350",
    borderRadius: 8, padding: "8px 12px", fontSize: 12,
    color: "#ef5350", marginBottom: 12, maxWidth: 360, width: "100%",
  },
  regras: {
    marginTop: 24, background: "#0d1b2e", border: "1px solid #1e3a5f",
    borderRadius: 12, padding: 16, maxWidth: 360, width: "100%",
    fontSize: 12, color: "#b0bec5", lineHeight: 1.8,
  },
};
