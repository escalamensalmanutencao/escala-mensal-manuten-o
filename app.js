(function () {
  "use strict";
  const R = window.Regras, C = window.CONFIG, $ = (s, r) => (r || document).querySelector(s);
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const DIA_EXT = ["SEGUNDA", "TERÇA", "QUARTA", "QUINTA", "SEXTA", "SÁBADO", "DOMINGO"];
  const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  const hojeIso = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-"); };
  const VAGA = /^\s*(em aberto|vago|vaga)/i;
  const E = { aba: "escala", modo: "ciclo", horas: false, turno: "", ciclos: [], equipe: [], config: null, usuarios: [], i: 0, mes: hojeIso().slice(0, 7), posto: null, sem: null, pend: null, perfil: null, email: "" };
  let sb;

  // ---------- utilidades de tela ----------
  let tAviso;
  function aviso(t, mal) { const a = $("#aviso"); a.textContent = t; a.className = "on" + (mal ? " mal" : ""); clearTimeout(tAviso); tAviso = setTimeout(() => (a.className = ""), mal ? 7000 : 3500); }
  function perguntar(titulo, texto, botao) {
    return new Promise((ok) => {
      const d = $("#dlg");
      d.innerHTML = `<h2>${esc(titulo)}</h2><p>${esc(texto)}</p><div class="barra"><button data-r="0">Cancelar</button><button class="pri" data-r="1">${esc(botao)}</button></div>`;
      d.onclick = (e) => { const b = e.target.closest("[data-r]"); if (b) d.close(b.dataset.r); };
      d.returnValue = "0"; d.onclose = () => ok(d.returnValue === "1"); d.showModal();
    });
  }
  const traduz = (e) => {
    const m = (e && e.message) || String(e);
    if (/Invalid login/i.test(m)) return "Usuário ou senha incorretos.";
    if (/different from the old|same_password/i.test(m)) return "A nova senha precisa ser diferente da atual.";
    if (/weak|at least \d+ char/i.test(m)) return "Senha fraca. Use pelo menos 8 caracteres, com letras e números.";
    if (/Email not confirmed/i.test(m)) return "Usuário ainda não confirmado no Supabase (Authentication > Users).";
    if (/fetch|network/i.test(m)) return "Sem conexão com o banco. Verifique a internet; se continuar, veja no Supabase se o projeto está pausado.";
    if (/escala_/.test(m) && /(not exist|schema cache|find the table)/i.test(m)) return "O banco ainda não foi instalado: rode o arquivo instalar.sql no Supabase.";
    if (/row-level security/i.test(m)) return "Seu perfil não permite esta alteração.";
    return m;
  };
  async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
  const edita = () => E.perfil === "adm" || E.perfil === "editor";
  const regraDe = (t) => (E.config.turnos.find((x) => x.nome === t) || {}).regra || "comercial";
  const horarioDe = (t) => (E.config.turnos.find((x) => x.nome === t) || {}).horario || "";
  const partes = (h) => String(h).trim().split(/\s{2,}|\s*[|\/]\s*/).filter(Boolean);
  const fimDe = (c) => R.somaDias(c.inicio, 27);
  const rotulo = (c) => `${R.br(c.inicio)} a ${R.br(fimDe(c))}/${fimDe(c).slice(0, 4)}`;
  const ordemTurno = (t) => { const i = E.config.turnos.findIndex((x) => x.nome === t); return i < 0 ? 99 : i; };
  const mapa = (c) => (c ? Object.fromEntries(c.linhas.map((l) => [l.posto, l.folgas])) : {});
  const vizinho = (c, n) => E.ciclos.find((x) => x.inicio === R.somaDias(c.inicio, 28 * n));
  const linhasDe = (c) => (E.pend && E.pend.id === c.id ? E.pend.linhas : c.linhas);

  const OLHO = (ab) => `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>${ab ? '<path d="M4 3l16 18"/>' : ""}</svg>`;
  const campoSenha = (id, rot, ac) => `<label for="${id}">${rot}</label><div class="senha"><input id="${id}" name="${id}" type="password" autocomplete="${ac}" required><button type="button" data-olho aria-label="Mostrar senha" title="Mostrar senha">${OLHO(false)}</button></div>`;
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-olho]"); if (!b) return;
    const i = b.previousElementSibling, v = i.type === "password"; i.type = v ? "text" : "password"; b.innerHTML = OLHO(v);
    b.title = v ? "Ocultar senha" : "Mostrar senha"; b.setAttribute("aria-label", b.title);
  });
  function telaNovaSenha() {
    $("#app").innerHTML = `<div class="entrada"><form><img src="logo.png" alt="RedeMob Consórcio"><h1>Crie a sua senha</h1>
      <p class="nota">Primeiro acesso de <b>${esc(E.email.split("@")[0])}</b>. Troque a senha provisória por uma só sua, com pelo menos 8 caracteres.</p>
      <input type="text" name="u" value="${esc(E.email)}" autocomplete="username" hidden>${campoSenha("nova", "Nova senha", "new-password")}${campoSenha("repete", "Repita a nova senha", "new-password")}
      <p class="msg-erro" role="alert"></p><button class="pri">Salvar e entrar</button><button type="button" data-a="sair">Sair</button></form></div>`;
    const f = $("form"), er = $(".msg-erro");
    f.onsubmit = async (ev) => {
      ev.preventDefault(); er.textContent = "";
      if (f.nova.value.length < 8) return (er.textContent = "A senha precisa ter pelo menos 8 caracteres.");
      if (/^(\d)\1+$|^12345678/.test(f.nova.value)) return (er.textContent = "Essa senha é fácil demais. Escolha outra.");
      if (f.nova.value !== f.repete.value) return (er.textContent = "As duas senhas não são iguais.");
      const b = $(".pri", f); b.disabled = true;
      try { await q(sb.auth.updateUser({ password: f.nova.value })); await q(sb.rpc("escala_senha_trocada")); await abrir(); aviso("Senha criada."); }
      catch (e) { if (er.isConnected) { er.textContent = traduz(e); b.disabled = false; } else telaEntrada(traduz(e)); }
    };
  }

  // ---------- entrada ----------
  function telaEntrada(erro) {
    $("#app").innerHTML = `<div class="entrada"><form><img src="logo.png" alt="RedeMob Consórcio"><h1>Escala dos Manutencionistas</h1>
      <label>Usuário<input name="u" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="nome.sobrenome" required></label>
      ${campoSenha("senha", "Senha", "current-password")}
      <p class="msg-erro" role="alert">${esc(erro || "")}</p><button class="pri">Entrar</button></form></div>`;
    const f = $("form");
    f.onsubmit = async (ev) => {
      ev.preventDefault(); const b = $(".pri", f); b.disabled = true; $(".msg-erro").textContent = "";
      const u = f.u.value.trim().toLowerCase();
      try { await q(sb.auth.signInWithPassword({ email: u.includes("@") ? u : u + "@" + C.DOMINIO, password: f.senha.value })); await abrir(); }
      catch (e) { const m = $(".msg-erro"); if (m) { m.textContent = traduz(e); b.disabled = false; } else telaEntrada(traduz(e)); }
    };
  }

  async function carregar() {
    const [cfg, eq, ci] = await Promise.all([
      q(sb.from("escala_config").select("*").eq("id", 1).single()),
      q(sb.from("escala_equipe").select("*").order("posto")),
      q(sb.from("escala_ciclos").select("*").order("inicio"))]);
    E.config = cfg; E.equipe = eq; E.ciclos = ci;
  }

  async function abrir() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return telaEntrada();
    E.email = session.user.email.toLowerCase();
    const eu = await q(sb.from("escala_usuarios").select("*").eq("email", E.email));
    if (!eu.length) { await sb.auth.signOut({ scope: "local" }); return telaEntrada("Este usuário não está na lista de acessos da Escala."); }
    if (eu[0].trocar_senha) return telaNovaSenha();
    E.perfil = eu[0].perfil;
    await carregar();
    const novos = edita() ? await garantirCiclos() : [];
    irParaHoje(); desenhar();
    if (novos.length) aviso(`Nova escala gerada automaticamente: ${novos.map((n) => R.br(n)).join(", ")}. Confira e publique.`);
  }
  function irParaHoje() { const h = hojeIso(); let i = E.ciclos.findIndex((c) => c.inicio <= h && fimDe(c) >= h); if (i < 0) i = E.ciclos.length - 1; E.i = Math.max(0, i); }

  // ---------- geração ----------
  const equipeBase = () => E.equipe.filter((e) => e.ativo).map((e) => ({ posto: e.posto, nome: e.nome, matricula: e.matricula, turno: e.turno, horario: horarioDe(e.turno), regra: regraDe(e.turno) }));
  const semente = () => (Math.random() * 2 ** 31) | 0;

  async function criarProximo() {
    const ult = E.ciclos[E.ciclos.length - 1];
    const inicio = ult ? R.somaDias(ult.inicio, 28) : R.somaDias(hojeIso(), -((R.paraData(hojeIso()).getUTCDay() + 6) % 7));
    const g = R.gerar(equipeBase(), mapa(ult), {}, semente());
    const { data, error } = await sb.from("escala_ciclos").insert({ inicio, linhas: g.linhas }).select().single();
    if (error) { if (error.code === "23505") { await carregar(); return null; } throw error; } // outra pessoa gerou ao mesmo tempo
    E.ciclos.push(data); g.avisos.forEach((a) => aviso(a, true));
    return inicio;
  }
  // Mantém sempre pronto o ciclo que cobre hoje + antecedência
  async function garantirCiclos() {
    const novos = [], limite = R.somaDias(hojeIso(), E.config.antecedencia);
    for (let k = 0; k < 40 && E.ciclos.length && fimDe(E.ciclos[E.ciclos.length - 1]) < limite; k++) { const n = await criarProximo(); if (n) novos.push(n); }
    return novos;
  }

  async function gravarCiclo(c, campos) {
    const d = await q(sb.from("escala_ciclos").update(campos).eq("id", c.id).eq("versao", c.versao).select());
    if (!d.length) { await carregar(); E.pend = null; desenhar(); throw new Error("Outra pessoa alterou esta escala antes. Ela foi recarregada; refaça a sua mudança."); }
    E.ciclos[E.ciclos.indexOf(c)] = d[0]; return d[0];
  }

  // Nome, matrícula e horário do cadastro valem no ciclo atual e nos próximos
  async function propagar() {
    const h = hojeIso();
    for (const c of E.ciclos.filter((x) => fimDe(x) >= h)) {
      let mudou = false;
      const linhas = c.linhas.map((l) => {
        const e = E.equipe.find((x) => x.posto === l.posto); if (!e) return l;
        const n = { ...l, nome: e.nome, matricula: e.matricula, horario: e.turno === l.turno ? horarioDe(l.turno) || l.horario : l.horario };
        if (n.nome !== l.nome || n.matricula !== l.matricula || n.horario !== l.horario) mudou = true;
        return n;
      });
      if (mudou) await gravarCiclo(c, { linhas });
    }
  }

  // ---------- moldura ----------
  const ABAS = [["escala", "Escala geral"], ["individual", "Escala individual"], ["equipe", "Equipe"], ["regras", "Regras e horários"], ["acessos", "Acessos"]];
  function desenhar() {
    const abas = ABAS.filter(([k]) => k !== "acessos" || E.perfil === "adm");
    $("#app").innerHTML = `<header class="topo"><img src="logo.png" alt="RedeMob Consórcio"><h1>Escala dos Manutencionistas</h1>
      <div class="quem"><span>${esc(E.email.split("@")[0])} · ${{ adm: "Administrador", editor: "Edição", leitura: "Visualização" }[E.perfil]}</span><button data-a="sair">Sair</button></div></header>
      <nav aria-label="Telas">${abas.map(([k, n]) => `<button data-aba="${k}" ${E.aba === k ? 'aria-current="page"' : ""}>${n}</button>`).join("")}</nav><main></main>`;
    ({ escala: vEscala, individual: vIndividual, equipe: vEquipe, regras: vRegras, acessos: vAcessos }[E.aba])($("main"));
  }

  // ---------- escala geral ----------
  function problemas(c, linhas) {
    const a = mapa(vizinho(c, -1)), d = mapa(vizinho(c, 1)), ls = [], cel = {};
    for (const l of linhas) for (const p of R.conferir(l.folgas, l.regra, a[l.posto], d[l.posto])) { ls.push(`${l.nome} (posto ${l.posto}): ${p.texto}`); p.dias.forEach((x) => (cel[l.posto + "-" + x] = p.texto)); }
    R.conferirGrupo(linhas).forEach((p) => ls.push(p.texto));
    const porPosto = (x) => (x ? Object.fromEntries(x.linhas.map((l) => [l.posto, l])) : {});
    const lei = R.conferirLei(linhas, c.inicio, porPosto(vizinho(c, -1)), porPosto(vizinho(c, 1)));
    lei.forEach((p) => p.dias.forEach((x) => (cel[p.posto + "-" + x] = p.texto)));
    return { ls, cel, lei: lei.map((p) => p.texto) };
  }

  // Colunas do ciclo ou do mês; cada coluna sabe de qual ciclo e dia ela vem
  function colunas() {
    const cols = [], h = hojeIso(); let ini, n;
    if (E.modo === "ciclo") { ini = E.ciclos[E.i].inicio; n = 28; }
    else { ini = E.mes + "-01"; const [a, m] = E.mes.split("-").map(Number); n = new Date(Date.UTC(a, m, 0)).getUTCDate(); }
    for (let k = 0; k < n; k++) {
      const iso = R.somaDias(ini, k), c = E.ciclos.find((x) => x.inicio <= iso && fimDe(x) >= iso), ds = (R.paraData(iso).getUTCDay() + 6) % 7;
      cols.push({ iso, c, i: c ? R.difDias(c.inicio, iso) : -1, ds, hj: iso === h });
    }
    return cols;
  }

  function tabela(cols, opt) {
    const cs = [...new Set(cols.map((x) => x.c).filter(Boolean))], idx = new Map(cs.map((c) => [c, new Map(linhasDe(c).map((l) => [l.posto, l]))]));
    const ult = {}; cs.forEach((c) => linhasDe(c).forEach((l) => (ult[l.posto] = l)));
    let ps = Object.values(ult).sort((a, b) => a.posto - b.posto); if (E.turno) ps = ps.filter((l) => l.turno === E.turno);
    const cl = (x) => (x.ds > 4 ? " fds" : "") + (x.ds === 6 ? " fs" : "") + (x.hj ? " hj" : "");
    let topo;
    if (E.modo === "ciclo") topo = [0, 1, 2, 3].map((w) => `<th colspan="7" class="fs">${w + 1}ª semana · ${R.br(cols[w * 7].iso)} a ${R.br(cols[w * 7 + 6].iso)}</th>`).join("");
    else topo = `<th colspan="${cols.length}">${MESES[+E.mes.slice(5) - 1]} de ${E.mes.slice(0, 4)}</th>`;
    const corpo = ps.map((p) => `<tr class="${VAGA.test(p.nome) ? "vaga" : ""}"><th scope="row" class="nome">${opt.imp ? `${p.posto}. ${esc(p.nome)}` : `<button data-ver="${p.posto}" title="Ver dias de trabalho e de folga">${p.posto}. ${esc(p.nome)}</button>`}</th><td class="turno">${esc(p.turno)}</td>${cols.map((x) => {
      const l = x.c && idx.get(x.c).get(p.posto); if (!l) return `<td class="d${cl(x)}">–</td>`;
      const f = l.folgas[x.i] === "1", ruim = opt.cel && opt.cel[p.posto + "-" + x.i], o = x.c.linhas.find((z) => z.posto === p.posto), mud = !opt.imp && (!o || o.folgas[x.i] !== l.folgas[x.i]);
      const t = f ? (E.horas ? "FOLGA" : "F") : E.horas ? partes(l.horario).map(esc).join("<br>") : "";
      const dica = `${l.nome}, ${DIA_EXT[x.ds].toLowerCase()} ${R.br(x.iso)}: ${f ? "folga" : "trabalho"}${ruim ? ". " + ruim : ""}`;
      return `<td class="d${cl(x)}${f ? " f" : ""}${ruim ? " ruim" : ""}${mud ? " mud" : ""}" title="${esc(dica)}">${opt.edita ? `<button data-cel="${p.posto}-${x.i}" aria-label="${esc(dica)}">${t}</button>` : t}</td>`;
    }).join("")}</tr>`).join("");
    const turnos = [...new Set(ps.map((l) => l.turno))].sort((a, b) => ordemTurno(a) - ordemTurno(b));
    const conta = (x, fn) => (x.c ? linhasDe(x.c).filter((l) => (!E.turno || l.turno === E.turno) && l.folgas[x.i] === "0" && fn(l)).length : "–");
    const lin = (n, fn, k) => `<tr class="${k || ""}"><td class="nome">${n}</td><td></td>${cols.map((x) => `<td class="${x.ds === 6 ? "fs" : ""}">${conta(x, fn)}</td>`).join("")}</tr>`;
    const temVaga = ps.some((l) => VAGA.test(l.nome));
    const pe = turnos.map((t) => lin("Escalados " + esc(t), (l) => l.turno === t)).join("") + lin("Total escalados", () => true, "tot") + (temVaga ? lin("Total sem posto em aberto", (l) => !VAGA.test(l.nome)) : "");
    return `<table class="grade${E.horas ? " horas" : ""}"><thead><tr><th class="nome">Manutencionista</th><th></th>${topo}</tr><tr><th class="nome"></th><th>Turno</th>${cols.map((x) => `<th class="${(x.ds === 6 ? "fs" : "") + (x.hj ? " hj" : "")}">${R.SEM[x.ds]}<br>${E.horas ? R.br(x.iso) : x.iso.slice(8)}</th>`).join("")}</tr></thead><tbody>${corpo}</tbody><tfoot>${pe}</tfoot></table>`;
  }

  function resumoHoje() {
    const h = hojeIso(), c = E.ciclos.find((x) => x.inicio <= h && fimDe(x) >= h); if (!c) return "";
    const i = R.difDias(c.inicio, h), g = c.linhas.filter((l) => !VAGA.test(l.nome)), f = g.filter((l) => l.folgas[i] === "1");
    return `<div class="hoje"><b>Hoje, ${DIA_EXT[(R.paraData(h).getUTCDay() + 6) % 7].toLowerCase()} ${R.br(h)}: ${g.length - f.length} trabalhando e ${f.length} de folga.</b>${f.length ? " Folga: " + f.map((l) => esc(l.nome.split(" ").slice(0, 2).join(" ").toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase()))).join(", ") + "." : ""}</div>`;
  }

  const lista = (v) => `<ul>${v.slice(0, 12).map((t) => `<li>${esc(t)}</li>`).join("")}${v.length > 12 ? `<li>e mais ${v.length - 12}</li>` : ""}</ul>`;
  function vEscala(m) {
    if (!E.ciclos.length) { m.innerHTML = `<div class="cartao"><p>Nenhuma escala gravada.</p>${edita() ? '<button class="pri" data-a="proximo">Gerar a primeira escala</button>' : ""}</div>`; return; }
    const ciclo = E.modo === "ciclo", c = E.ciclos[E.i], rasc = c.status === "rascunho", pode = ciclo && edita() && rasc, cols = colunas();
    const pr = ciclo ? problemas(c, linhasDe(c)) : null;
    const [a, me] = E.mes.split("-");
    m.innerHTML = `${resumoHoje()}
      <div class="barra"><span class="seg" role="group" aria-label="Forma de ver"><button data-a="m-ciclo" aria-pressed="${ciclo}">Ciclo de 4 semanas</button><button data-a="m-mes" aria-pressed="${!ciclo}">Mês</button></span>
        <button data-a="ant" aria-label="Anterior" ${ciclo && E.i === 0 ? "disabled" : ""}>◀</button><span class="periodo">${ciclo ? rotulo(c) : MESES[+me - 1] + " de " + a}</span><button data-a="prox" aria-label="Próximo" ${ciclo && E.i === E.ciclos.length - 1 ? "disabled" : ""}>▶</button>
        <button data-a="hoje">Hoje</button>${ciclo ? `<span class="selo ${rasc ? "" : "pub"}">${rasc ? "Rascunho" : "Publicada"}</span>` : ""}
        <span class="fim">${edita() ? '<button data-a="proximo">Gerar próximo ciclo</button>' : ""}${pode ? '<button data-a="refazer">Refazer esta escala</button><button class="ok" data-a="publicar">Publicar</button>' : ""}${ciclo && edita() && !rasc ? '<button data-a="reabrir">Reabrir para editar</button>' : ""}</span></div>
      <div class="barra"><label>Turno <select data-c="turno"><option value="">Todos</option>${E.config.turnos.map((t) => `<option ${E.turno === t.nome ? "selected" : ""}>${esc(t.nome)}</option>`).join("")}</select></label>
        <button data-a="horas" aria-pressed="${E.horas}">${E.horas ? "Ocultar horários" : "Mostrar horários"}</button>
        <span class="fim">${ciclo ? '<button data-a="excel">Baixar Excel</button>' : ""}<button data-a="imp-geral">Imprimir / PDF</button></span></div>
      ${E.pend ? `<div class="pend"><b>Alterações ainda não salvas</b><button data-a="desfazer">Desfazer</button><button class="pri" data-a="salvar">Salvar alterações</button></div>` : ""}
      ${pr ? `<div class="confere ${pr.ls.length ? "mal" : ""}">${pr.ls.length ? `${pr.ls.length} ponto(s) fora do padrão do DP${lista(pr.ls)}` : "✓ Padrão do DP cumprido, inclusive na virada entre os ciclos"}</div><div class="confere ${pr.lei.length ? "mal" : ""}">${pr.lei.length ? `Infringe a lei (não pode ser publicada)${lista(pr.lei)}` : "✓ Dentro da lei: EC 141/2026 (fim da 6x1) e CLT"}</div>` : ""}
      <div class="rola">${tabela(cols, { edita: pode, cel: pr && pr.cel })}</div>
      <div class="legenda"><span><i style="background:var(--verde)"></i>F = folga</span><span><i></i>Trabalho</span><span><i style="background:var(--fds)"></i>Trabalho no fim de semana</span>${pode ? "<span>Clique em um dia para trocar entre trabalho e folga.</span>" : ""}${ciclo && c.alterado_por ? `<span>Última alteração: ${esc(c.alterado_por)}, ${new Date(c.alterado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>` : ""}</div>`;
  }

  function redesenharMantendo() {
    const r = $(".rola"), x = r && r.scrollLeft, y = r && r.scrollTop, wy = scrollY, at = document.activeElement, foco = at && at.dataset && (at.dataset.cel ? `[data-cel="${at.dataset.cel}"]` : at.dataset.sem ? `[data-sem="${at.dataset.sem}"]` : "");
    desenhar(); const n = $(".rola"); if (n && r) { n.scrollLeft = x; n.scrollTop = y; } scrollTo(0, wy);
    if (foco) { const b = $(foco); if (b) b.focus({ preventScroll: true }); }
  }
  function alternar(chave) {
    const [p, i] = chave.split("-").map(Number), c = E.ciclos[E.i];
    if (!E.pend) E.pend = { id: c.id, linhas: c.linhas.map((l) => ({ ...l })) };
    const l = E.pend.linhas.find((x) => x.posto === p); l.folgas = l.folgas.slice(0, i) + (l.folgas[i] === "1" ? "0" : "1") + l.folgas.slice(i + 1);
    if (JSON.stringify(E.pend.linhas) === JSON.stringify(c.linhas)) E.pend = null;
    redesenharMantendo();
  }

  // ---------- individual ----------
  function folha(c, l) {
    return `<section class="folha"><div class="cab"><img src="logo.png" alt="RedeMob Consórcio"><h2>Escala individual · Manutencionista · Ciclo de 4 semanas</h2></div>
      <div class="dados"><span><b>Profissional:</b> ${esc(l.nome)}</span>${l.matricula ? `<span><b>Matrícula:</b> ${esc(l.matricula)}</span>` : ""}<span><b>Posto:</b> ${l.posto}</span><span><b>Turno:</b> ${esc(l.turno)}</span><span><b>Horário:</b> ${partes(l.horario).map(esc).join(" e ")}</span></div>
      ${[0, 1, 2, 3].map((w) => { const d = [0, 1, 2, 3, 4, 5, 6]; return `<table><caption>${w + 1}ª semana · ${R.br(R.somaDias(c.inicio, w * 7))} a ${R.br(R.somaDias(c.inicio, w * 7 + 6))}</caption><thead><tr>${d.map((k) => `<th>${DIA_EXT[k]}<b>${R.br(R.somaDias(c.inicio, w * 7 + k))}</b></th>`).join("")}</tr></thead><tbody><tr>${d.map((k) => { const f = l.folgas[w * 7 + k] === "1"; return `<td class="${f ? "f" : k > 4 ? "fds" : ""}">${f ? "FOLGA" : partes(l.horario).map(esc).join("<br>")}</td>`; }).join("")}</tr></tbody></table>`; }).join("")}</section>`;
  }
  // Semana escolhida: dias de trabalho de um lado, folgas do outro
  function separado(c, l) {
    const h = hojeIso(), dentro = c.inicio <= h && fimDe(c) >= h, atual = dentro ? (R.difDias(c.inicio, h) / 7) | 0 : -1;
    const s = E.sem == null ? Math.max(0, atual) : E.sem, ws = s < 0 ? [0, 1, 2, 3] : [s];
    const nome = esc(l.nome);
    const bloco = (w) => {
      const dias = [0, 1, 2, 3, 4, 5, 6].map((k) => ({ k, iso: R.somaDias(c.inicio, w * 7 + k), f: l.folgas[w * 7 + k] === "1" }));
      const item = (d) => `<li class="${d.iso === h ? "hj" : ""}"><b>${DIA_EXT[d.k][0] + DIA_EXT[d.k].slice(1).toLowerCase()}</b><span>${R.br(d.iso)}${d.iso === h ? " · hoje" : ""}</span>${d.f ? "" : `<small>${partes(l.horario).map(esc).join(" e ")}</small>`}</li>`;
      const t = dias.filter((d) => !d.f), f = dias.filter((d) => d.f);
      return `<section class="semana"><h3>${w + 1}ª semana · ${R.br(dias[0].iso)} a ${R.br(dias[6].iso)}${w === atual ? " · semana atual" : ""}</h3><div class="lados">
        <div class="lado trab"><h4>Vai trabalhar <span>${t.length} ${t.length === 1 ? "dia" : "dias"}</span></h4><ul>${t.map(item).join("")}</ul></div>
        <div class="lado folg"><h4>Vai folgar <span>${f.length} ${f.length === 1 ? "dia" : "dias"}</span></h4><ul>${f.map(item).join("")}</ul></div></div></section>`;
    };
    return `<div class="cartao separado"><h2>${nome}</h2><p class="nota">Posto ${l.posto} · Turno ${esc(l.turno)}</p>
      <span class="seg" role="group" aria-label="Semana">${[0, 1, 2, 3].map((w) => `<button data-sem="${w}" aria-pressed="${s === w}">${w + 1}ª semana</button>`).join("")}<button data-sem="-1" aria-pressed="${s < 0}">Todas</button></span>${ws.map(bloco).join("")}</div>`;
  }
  function vIndividual(m) {
    if (!E.ciclos.length) { m.innerHTML = "<p>Nenhuma escala gravada.</p>"; return; }
    const c = E.ciclos[E.i], l = c.linhas.find((x) => x.posto === E.posto) || c.linhas[0]; E.posto = l.posto;
    m.innerHTML = `<div class="barra"><button data-a="ant" aria-label="Ciclo anterior" ${E.i === 0 ? "disabled" : ""}>◀</button><span class="periodo">${rotulo(c)}</span><button data-a="prox" aria-label="Próximo ciclo" ${E.i === E.ciclos.length - 1 ? "disabled" : ""}>▶</button><span class="selo ${c.status === "rascunho" ? "" : "pub"}">${c.status === "rascunho" ? "Rascunho" : "Publicada"}</span>
      <label>Manutencionista <select data-c="posto">${c.linhas.map((x) => `<option value="${x.posto}" ${x.posto === l.posto ? "selected" : ""}>${x.posto}. ${esc(x.nome)}</option>`).join("")}</select></label>
      <span class="fim"><button data-a="imp-um">Imprimir esta</button><button data-a="imp-todos">Imprimir todos</button></span></div>${separado(c, l)}${folha(c, l)}`;
  }
  async function imprimir(html) {
    const d = $("#impressao"); d.innerHTML = html;
    await Promise.all([...d.querySelectorAll("img")].map((i) => i.decode().catch(() => 0)));
    window.print();
  }

  // ---------- equipe ----------
  const opTurno = (s) => E.config.turnos.map((t) => `<option ${t.nome === s ? "selected" : ""}>${esc(t.nome)}</option>`).join("");
  function vEquipe(m) {
    const ro = edita() ? "" : "disabled";
    const lin = (e) => `<tr data-novo="${e.novo ? 1 : ""}"><td class="curto"><input name="posto" type="number" min="1" value="${e.posto}" ${e.novo ? "" : "readonly"} ${ro} aria-label="Posto"></td><td><input name="nome" value="${esc(e.nome)}" ${ro} aria-label="Nome"></td><td><input name="matricula" value="${esc(e.matricula)}" ${ro} aria-label="Matrícula"></td><td><select name="turno" ${ro} aria-label="Turno">${opTurno(e.turno)}</select></td><td><input name="ativo" type="checkbox" ${e.ativo ? "checked" : ""} ${ro} aria-label="Entra na escala"></td></tr>`;
    m.innerHTML = `<div class="cartao"><h2>Equipe</h2><p class="nota">Trocar o nome ou a matrícula vale na escala atual e nas próximas. Trocar o turno, incluir um posto ou tirar alguém da escala vale a partir do próximo ciclo gerado; se ele já existir como rascunho, abra-o e use “Refazer esta escala”.</p>
      <div style="overflow-x:auto"><table class="lista"><thead><tr><th>Posto</th><th>Nome</th><th>Matrícula</th><th>Turno</th><th>Na escala</th></tr></thead><tbody>${E.equipe.map(lin).join("")}</tbody></table></div>
      ${edita() ? '<div class="barra" style="margin-top:14px"><button data-a="novo-posto">Incluir posto</button><span class="fim"><button class="pri" data-a="salvar-equipe">Salvar equipe</button></span></div>' : ""}</div>`;
    m.novoPosto = () => { const n = Math.max(0, ...[...m.querySelectorAll("[name=posto]")].map((i) => +i.value)) + 1; $("tbody", m).insertAdjacentHTML("beforeend", lin({ posto: n, nome: "", matricula: "", turno: "Comercial", ativo: true, novo: 1 })); m.querySelector("tr:last-child [name=nome]").focus(); };
  }
  async function salvarEquipe() {
    const ls = [...document.querySelectorAll("main tbody tr")].map((t) => ({ posto: +$("[name=posto]", t).value, nome: $("[name=nome]", t).value.trim(), matricula: $("[name=matricula]", t).value.trim(), turno: $("[name=turno]", t).value, ativo: $("[name=ativo]", t).checked }));
    if (ls.some((l) => !l.nome || !Number.isInteger(l.posto) || l.posto < 1)) throw new Error("Preencha o posto e o nome em todas as linhas (use EM ABERTO para vaga).");
    if (new Set(ls.map((l) => l.posto)).size !== ls.length) throw new Error("Há dois postos com o mesmo número.");
    await q(sb.from("escala_equipe").upsert(ls).select()); await carregar(); await propagar(); desenhar(); aviso("Equipe salva.");
  }

  // ---------- regras ----------
  function vRegras(m) {
    const ro = edita() ? "" : "disabled";
    m.innerHTML = `<div class="cartao regras"><h2>Padrão do DP</h2><ul>
      <li><b>Todos:</b> ciclo de 4 semanas, 2 folgas por semana, no máximo 5 e no mínimo 2 dias seguidos de trabalho, nunca 3 folgas seguidas.</li>
      <li><b>Turnos em revezamento (1º e 2º):</b> folga todo domingo. No sábado só 1 trabalha, e folga na quarta; os dois se alternam a cada semana.</li>
      <li><b>Comercial (e 4º):</b> no ciclo, 2 sábados e 2 domingos de folga, sendo 1 fim de semana completo. Folgas em dias úteis da mesma semana são seguidas.</li>
      <li><b>Cobertura:</b> as folgas do Comercial são distribuídas para manter o número de escalados parecido entre os dias úteis e entre os fins de semana.</li>
      <li><b>Revezamento de folgas longas:</b> além do sábado + domingo, o sistema procura dar a cada um uma sexta + sábado ou um domingo + segunda, alternando de um ciclo para o outro.</li>
      <li><b>Virada:</b> cada novo ciclo começa olhando os últimos dias do anterior, para os limites valerem também na emenda.</li></ul></div>
      <div class="cartao regras"><h2>Limites da lei</h2><p class="nota">O sistema confere estes pontos em toda escala e não deixa publicar a que infringir.</p><ul>
      <li><b>EC 141/2026 (fim da 6x1):</b> 2 folgas por semana; até 42h por semana de 16/12/2026 a 15/12/2027 e até 40h a partir de 16/12/2027.</li>
      <li><b>Por dia:</b> até 8h24 sem hora extra enquanto valer o limite de 42h; depois, 8h.</li>
      <li><b>CLT:</b> no máximo 6 dias seguidos sem folga (o padrão do DP usa 5), 11h de descanso entre um dia e outro e pelo menos 1h de intervalo.</li>
      <li><b>Domingos:</b> folga em pelo menos 1 a cada 4 semanas. O sistema avisa, mas não bloqueia. Para mulheres a regra é a cada 15 dias (CLT, art. 386), e isso precisa ser conferido à mão.</li></ul>
      <div style="overflow-x:auto"><table class="lista"><thead><tr><th>Turno</th><th>Por dia</th><th>Por semana</th><th>Hoje</th><th>A partir de 16/12/2027</th></tr></thead><tbody class="lei">${E.config.turnos.map((t) => {
        const a = R.conferirHorario(t.horario, hojeIso()), d = R.conferirHorario(t.horario, R.LEI.definitivo), v = (x) => (x.erros.length ? `<b class="nao">Fora da lei:</b> ${esc(x.erros.join("; "))}` : x.atencao.length ? `<b class="cui">Atenção:</b> ${esc(x.atencao.join("; "))}` : '<b class="sim">Dentro da lei</b>');
        return `<tr><td><b>${esc(t.nome)}</b></td><td>${a.j ? R.hm(a.j.dia) : "–"}</td><td>${a.j ? R.hm(a.j.dia * 5) : "–"}</td><td>${v(a)}</td><td>${v(d)}</td></tr>`; }).join("")}</tbody></table></div></div>
      <div class="cartao"><h2>Turnos e horários</h2><p class="nota">Mudar o horário atualiza a escala atual e as próximas. Separe os dois períodos com espaços, como na planilha.</p>
      <div style="overflow-x:auto"><table class="lista"><thead><tr><th>Turno</th><th>Horário</th><th>Regra de folgas</th></tr></thead><tbody class="turnos">${E.config.turnos.map((t) => `<tr><td><b>${esc(t.nome)}</b></td><td><input name="horario" value="${esc(t.horario)}" ${ro} aria-label="Horário do turno ${esc(t.nome)}"></td><td><select name="regra" ${ro} aria-label="Regra do turno ${esc(t.nome)}"><option value="comercial" ${t.regra === "comercial" ? "selected" : ""}>Comercial</option><option value="revezamento" ${t.regra === "revezamento" ? "selected" : ""}>Revezamento (domingo sempre livre)</option></select></td></tr>`).join("")}</tbody></table></div>
      <p><label>Gerar o próximo ciclo quando faltarem <input name="ant" type="number" min="0" max="60" value="${E.config.antecedencia}" style="width:84px" ${ro}> dias para acabar o atual</label></p>
      ${edita() ? '<button class="pri" data-a="salvar-regras">Salvar</button>' : ""}</div>`;
  }
  async function salvarRegras() {
    const tr = [...document.querySelectorAll("main tbody.turnos tr")], a = +$("[name=ant]").value;
    const turnos = E.config.turnos.map((t, i) => ({ nome: t.nome, horario: $("[name=horario]", tr[i]).value.trim(), regra: $("[name=regra]", tr[i]).value }));
    const ruim = turnos.map((t) => [t, R.conferirHorario(t.horario, hojeIso()).erros]).find(([, e]) => e.length);
    if (ruim) throw new Error(`Turno ${ruim[0].nome}: ${ruim[1].join("; ")}.`);
    if (!Number.isInteger(a) || a < 0 || a > 60) throw new Error("A antecedência deve ficar entre 0 e 60 dias.");
    await q(sb.from("escala_config").update({ turnos, antecedencia: a }).eq("id", 1).select()); await carregar(); await propagar(); await garantirCiclos(); desenhar(); aviso("Regras e horários salvos.");
  }

  // ---------- acessos ----------
  async function vAcessos(m) {
    m.innerHTML = '<p class="carregando">Carregando…</p>';
    try { E.usuarios = await q(sb.from("escala_usuarios").select("*").order("nome")); } catch (e) { return aviso(traduz(e), true); }
    if (E.aba !== "acessos") return;
    const N = { adm: "Administrador", editor: "Edição", leitura: "Visualização" };
    m.innerHTML = `<div class="cartao"><h2>Quem acessa a escala</h2><p class="nota">Aqui você define o que cada um pode fazer. Para uma pessoa nova, crie antes o usuário no Supabase, em Authentication › Users, com uma senha provisória; no primeiro acesso ela cria a própria senha.</p>
      <div style="overflow-x:auto"><table class="lista"><thead><tr><th>Nome</th><th>Usuário</th><th>Perfil</th><th></th></tr></thead><tbody>${E.usuarios.map((u) => `<tr><td>${esc(u.nome)}</td><td>${esc(u.email.replace("@" + C.DOMINIO, ""))}</td><td>${u.email === E.email ? N[u.perfil] : `<select data-perfil="${esc(u.email)}" aria-label="Perfil de ${esc(u.nome)}">${Object.keys(N).map((k) => `<option value="${k}" ${k === u.perfil ? "selected" : ""}>${N[k]}</option>`).join("")}</select>`}</td><td>${u.email === E.email ? "Você" : `<button class="perigo" data-tira="${esc(u.email)}">Remover</button>`}</td></tr>`).join("")}</tbody></table></div>
      <form class="barra" id="novo-acesso" style="margin-top:16px"><input name="nome" placeholder="Nome" aria-label="Nome" required><input name="email" placeholder="nome.sobrenome" aria-label="Usuário" autocapitalize="none" required><select name="perfil" aria-label="Perfil"><option value="leitura">Visualização</option><option value="editor">Edição</option><option value="adm">Administrador</option></select><button class="pri">Dar acesso</button></form></div>`;
    $("#novo-acesso").onsubmit = (ev) => { ev.preventDefault(); const f = ev.target, u = f.email.value.trim().toLowerCase(); tentar(async () => { await q(sb.from("escala_usuarios").insert({ nome: f.nome.value.trim(), email: u.includes("@") ? u : u + "@" + C.DOMINIO, perfil: f.perfil.value }).select()); aviso("Acesso liberado."); await vAcessos(m); }); };
  }

  // ---------- excel no formato da planilha ----------
  function carregaExcel() { return window.ExcelJS ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement("script"); s.src = "libs/exceljs.min.js"; s.onload = ok; s.onerror = () => no(new Error("Não foi possível carregar o gerador de Excel.")); document.head.append(s); }); }
  async function excel(c) {
    await carregaExcel();
    const wb = new ExcelJS.Workbook(), borda = { style: "thin", color: { argb: "FF9FADB4" } }, B = { top: borda, left: borda, right: borda, bottom: borda };
    const cor = (x) => ({ type: "pattern", pattern: "solid", fgColor: { argb: "FF" + x } }), meio = { horizontal: "center", vertical: "middle", wrapText: true };
    const p = (cel, v, o) => { cel.value = v; cel.alignment = o.al || meio; cel.border = B; if (o.f) cel.fill = cor(o.f); cel.font = { name: "Calibri", size: o.s || 10, bold: !!o.b, color: { argb: "FF" + (o.c || "000000") } }; };
    const img = wb.addImage({ buffer: await (await fetch("logo.png")).arrayBuffer(), extension: "png" }), data = (i) => R.paraData(R.somaDias(c.inicio, i));
    const w = wb.addWorksheet("ESCALA", { views: [{ state: "frozen", xSplit: 4, ySplit: 5, showGridLines: false }], pageSetup: { orientation: "landscape", paperSize: 8, fitToPage: true, fitToWidth: 1, fitToHeight: 1 } });
    w.getColumn(1).width = 34; w.getColumn(2).width = 11; w.getColumn(3).width = 7; w.getColumn(4).width = 11; for (let i = 0; i < 28; i++) w.getColumn(5 + i).width = 13.5;
    w.addImage(img, { tl: { col: 0.1, row: 0.1 }, ext: { width: 190, height: 45 } });
    w.getCell("E1").value = "ESCALA DOS MANUTENCIONISTAS · " + rotulo(c); w.getCell("E1").font = { name: "Calibri", size: 16, bold: true, color: { argb: "FF1F4E78" } }; w.getRow(1).height = 26;
    for (let k = 0; k < 4; k++) { w.mergeCells(3, 5 + k * 7, 3, 11 + k * 7); p(w.getCell(3, 5 + k * 7), `${k + 1}ª SEMANA  •  ${R.br(R.somaDias(c.inicio, k * 7))} a ${R.br(R.somaDias(c.inicio, k * 7 + 6))}`, { f: k % 2 ? "2E75B6" : "1F4E78", c: "FFFFFF", b: 1, s: 11 }); }
    ["NOME", "MATRÍCULA", "POSTO", "TURNO"].forEach((t, i) => p(w.getCell(5, i + 1), t, { f: "1F4E78", c: "FFFFFF", b: 1 }));
    for (let i = 0; i < 28; i++) { p(w.getCell(4, 5 + i), DIA_EXT[i % 7], { f: "1F4E78", c: "FFFFFF", b: 1 }); const d = w.getCell(5, 5 + i); p(d, data(i), { f: "FFFF99", b: 1 }); d.numFmt = "dd/mm"; }
    const L = c.linhas, r0 = 6, r1 = r0 + L.length - 1;
    L.forEach((l, k) => {
      const r = r0 + k; w.getRow(r).height = 32;
      p(w.getCell(r, 1), l.nome, { b: 1, al: { vertical: "middle", wrapText: true } }); p(w.getCell(r, 2), l.matricula, {}); p(w.getCell(r, 3), l.posto, {}); p(w.getCell(r, 4), l.turno, {});
      for (let i = 0; i < 28; i++) { const f = l.folgas[i] === "1"; p(w.getCell(r, 5 + i), f ? "FOLGA" : partes(l.horario).join("\n"), f ? { f: "C6EFCE", c: "006100", b: 1 } : { f: i % 7 > 4 ? "DDEBF7" : null, s: 9 }); }
    });
    let r = r1 + 2; p(w.getCell(r, 1), "COBERTURA DIÁRIA", { f: "1F4E78", c: "FFFFFF", b: 1 }); r++;
    const ini = r, ts = [...new Set(L.map((l) => l.turno))].sort((a, b) => ordemTurno(a) - ordemTurno(b));
    ts.concat([null]).forEach((t) => {
      p(w.getCell(r, 1), t ? "Escalados " + t : "Total escalados", { b: 1, al: { vertical: "middle" } });
      for (let i = 0; i < 28; i++) { const K = w.getColumn(5 + i).letter, n = L.filter((l) => l.folgas[i] === "0" && (!t || l.turno === t)).length; p(w.getCell(r, 5 + i), { formula: t ? `COUNTIFS($D$${r0}:$D$${r1},"${t}",${K}$${r0}:${K}$${r1},"<>FOLGA")` : `SUM(${K}${ini}:${K}${r - 1})`, result: n }, { b: !t }); }
      r++;
    });
    for (const l of L) {
      const s = wb.addWorksheet("Posto - " + String(l.posto).padStart(2, "0"), { views: [{ showGridLines: false }], pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 1 } });
      for (let i = 1; i <= 7; i++) s.getColumn(i).width = 18;
      s.addImage(img, { tl: { col: 0.1, row: 0.1 }, ext: { width: 170, height: 40 } }); s.getRow(1).height = 36;
      s.mergeCells("C1:G1"); s.getCell("C1").value = "ESCALA INDIVIDUAL – MANUTENCIONISTA – CICLO DE 4 SEMANAS"; s.getCell("C1").font = { name: "Calibri", size: 14, bold: true, color: { argb: "FF1F4E78" } }; s.getCell("C1").alignment = { vertical: "middle" };
      s.getCell("A2").value = `Profissional: ${l.nome}${l.matricula ? "   •   Matrícula: " + l.matricula : ""}   •   Posto: ${l.posto}   •   Turno: ${l.turno}   •   Horário: ${partes(l.horario).join(" e ")}`; s.getCell("A2").font = { name: "Calibri", size: 11, bold: true };
      for (let k = 0; k < 4; k++) {
        const b = 4 + k * 5; s.mergeCells(b, 1, b, 7); p(s.getCell(b, 1), `${k + 1}ª SEMANA  •  ${R.br(R.somaDias(c.inicio, k * 7))} a ${R.br(R.somaDias(c.inicio, k * 7 + 6))}`, { f: k % 2 ? "2E75B6" : "1F4E78", c: "FFFFFF", b: 1, s: 11 }); s.getRow(b + 3).height = 34;
        for (let d = 0; d < 7; d++) { const i = k * 7 + d, f = l.folgas[i] === "1", x = s.getCell(b + 2, d + 1); p(s.getCell(b + 1, d + 1), DIA_EXT[d], { f: "DDEBF7", c: "1F4E78", b: 1 }); p(x, data(i), { f: "FFFF99", b: 1 }); x.numFmt = "dd/mm"; p(s.getCell(b + 3, d + 1), f ? "FOLGA" : partes(l.horario).join("\n"), f ? { f: "C6EFCE", c: "006100", b: 1 } : { f: d > 4 ? "DDEBF7" : null }); }
      }
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = `Escala manutencionistas ${c.inicio} a ${fimDe(c)}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // ---------- ações ----------
  let ocupado = false;
  async function tentar(fn) { if (ocupado) return; ocupado = true; document.body.style.cursor = "progress"; try { await fn(); } catch (e) { console.error(e); aviso(traduz(e), true); } finally { ocupado = false; document.body.style.cursor = ""; } }
  const largar = async () => !E.pend || ((await perguntar("Descartar alterações?", "Há mudanças nesta escala que ainda não foram salvas.", "Descartar")) && ((E.pend = null), true));
  const mudaMes = (n) => { const [a, m] = E.mes.split("-").map(Number), d = new Date(Date.UTC(a, m - 1 + n, 1)); E.mes = d.toISOString().slice(0, 7); };
  const ACOES = {
    sair: async () => { if (!(await largar())) return; await sb.auth.signOut({ scope: "local" }); E.perfil = null; E.aba = "escala"; telaEntrada(); },
    "m-ciclo": async () => { E.modo = "ciclo"; desenhar(); },
    "m-mes": async () => { if (!(await largar())) return; E.modo = "mes"; const c = E.ciclos[E.i], h = hojeIso(); E.mes = (c.inicio <= h && fimDe(c) >= h ? h : c.inicio).slice(0, 7); desenhar(); },
    ant: async () => { if (!(await largar())) return; if (E.aba === "escala" && E.modo === "mes") mudaMes(-1); else { E.i--; E.sem = null; } desenhar(); },
    prox: async () => { if (!(await largar())) return; if (E.aba === "escala" && E.modo === "mes") mudaMes(1); else { E.i++; E.sem = null; } desenhar(); },
    hoje: async () => { if (!(await largar())) return; E.mes = hojeIso().slice(0, 7); irParaHoje(); desenhar(); },
    horas: async () => { E.horas = !E.horas; desenhar(); },
    proximo: async () => { if (!(await largar())) return; const n = await criarProximo(); E.modo = "ciclo"; E.i = E.ciclos.length - 1; desenhar(); if (n) aviso("Próximo ciclo gerado como rascunho."); },
    refazer: async () => {
      const c = E.ciclos[E.i]; if (E.pend && !(await largar())) return;
      const g = R.gerar(equipeBase(), mapa(vizinho(c, -1)), mapa(vizinho(c, 1)), semente()); E.pend = { id: c.id, linhas: g.linhas }; desenhar();
      aviso(g.avisos[0] || "Nova sugestão pronta. Salve se gostar ou desfaça para voltar.", !!g.avisos[0]);
    },
    desfazer: async () => { E.pend = null; redesenharMantendo(); },
    salvar: async () => { await gravarCiclo(E.ciclos[E.i], { linhas: E.pend.linhas }); E.pend = null; redesenharMantendo(); aviso("Escala salva."); },
    publicar: async () => {
      if (E.pend) throw new Error("Salve ou desfaça as alterações antes de publicar.");
      const c = E.ciclos[E.i], pr = problemas(c, c.linhas), n = pr.ls.length;
      if (pr.lei.length) throw new Error("Esta escala infringe a lei e não pode ser publicada. Veja os pontos em vermelho e corrija.");
      if (n && !(await perguntar("Publicar assim mesmo?", `Há ${n} ponto(s) fora do padrão do DP nesta escala.`, "Publicar"))) return;
      await gravarCiclo(c, { status: "publicada" }); desenhar(); aviso("Escala publicada.");
    },
    reabrir: async () => { if (!(await perguntar("Reabrir a escala?", "Ela volta a rascunho para você alterar. Depois, publique de novo.", "Reabrir"))) return; await gravarCiclo(E.ciclos[E.i], { status: "rascunho" }); desenhar(); },
    excel: async () => { if (E.pend) throw new Error("Salve ou desfaça as alterações antes de baixar."); aviso("Montando a planilha…"); await excel(E.ciclos[E.i]); },
    "imp-geral": async () => { if (E.pend) throw new Error("Salve ou desfaça as alterações antes de imprimir."); const h = E.horas; E.horas = false; const t = tabela(colunas(), { imp: 1 }); E.horas = h; await imprimir(`<div class="titulo-imp"><img src="logo.png" alt=""><h2>Escala dos Manutencionistas · ${E.modo === "ciclo" ? rotulo(E.ciclos[E.i]) : MESES[+E.mes.slice(5) - 1] + " de " + E.mes.slice(0, 4)}${E.modo === "ciclo" && E.ciclos[E.i].status === "rascunho" ? " (rascunho)" : ""}</h2></div>${t}<p>F = folga</p>`); },
    "imp-um": async () => { const c = E.ciclos[E.i]; await imprimir(folha(c, c.linhas.find((l) => l.posto === E.posto))); },
    "imp-todos": async () => { const c = E.ciclos[E.i]; await imprimir(c.linhas.filter((l) => !VAGA.test(l.nome)).map((l) => folha(c, l)).join("")); },
    "novo-posto": async () => $("main").novoPosto(),
    "salvar-equipe": salvarEquipe, "salvar-regras": salvarRegras
  };
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("#app button"); if (!b) return;
    if (b.dataset.cel) return ocupado ? null : alternar(b.dataset.cel);
    if (b.dataset.sem) { E.sem = +b.dataset.sem; return redesenharMantendo(); }
    if (b.dataset.ver) return tentar(async () => { if (!(await largar())) return; E.posto = +b.dataset.ver; E.sem = null; if (E.modo === "mes") { const i = E.ciclos.findIndex((c) => fimDe(c) >= (E.mes === hojeIso().slice(0, 7) ? hojeIso() : E.mes + "-01")); if (i >= 0) E.i = i; } E.aba = "individual"; desenhar(); scrollTo(0, 0); });
    if (b.dataset.aba) return tentar(async () => { if (await largar()) { E.aba = b.dataset.aba; desenhar(); } });
    if (b.dataset.tira) return tentar(async () => { if (!(await perguntar("Remover acesso?", `${b.dataset.tira.split("@")[0]} deixa de ver a escala.`, "Remover"))) return; await q(sb.from("escala_usuarios").delete().eq("email", b.dataset.tira).select()); await vAcessos($("main")); });
    if (ACOES[b.dataset.a]) tentar(ACOES[b.dataset.a]);
  });
  document.addEventListener("change", (ev) => {
    const t = ev.target;
    if (t.dataset.c === "turno") { E.turno = t.value; desenhar(); }
    else if (t.dataset.c === "posto") { E.posto = +t.value; desenhar(); }
    else if (t.dataset.perfil) tentar(async () => { await q(sb.from("escala_usuarios").update({ perfil: t.value }).eq("email", t.dataset.perfil).select()); aviso("Perfil alterado."); });
  });
  addEventListener("beforeunload", (e) => { if (E.pend) e.preventDefault(); });

  // ---------- início ----------
  C.URL = String(C.URL).trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, ""); C.CHAVE = String(C.CHAVE).trim();
  const secreta = () => { try { return /^sb_secret_/.test(C.CHAVE) || JSON.parse(atob(C.CHAVE.split(".")[1])).role === "service_role"; } catch (e) { return false; } };
  if (secreta()) { $("#app").innerHTML = '<div class="carregando"><h2>Chave errada no config.js</h2><p>Essa é a chave secreta, que dá acesso total ao banco. Troque pela “publishable” e, se este arquivo já foi para o GitHub, gere outra chave secreta no Supabase.</p></div>'; return; }
  if (!/^https?:\/\//.test(C.URL) || /COLE_AQUI/.test(C.CHAVE)) { $("#app").innerHTML = '<div class="carregando"><h2>Falta ligar o banco</h2><p>Abra o arquivo config.js e cole a Project URL e a chave publishable do Supabase.</p></div>'; return; }
  sb = window.supabase.createClient(C.URL, C.CHAVE);
  abrir().catch((e) => { console.error(e); telaEntrada(traduz(e)); });
})();
