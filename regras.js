/* Motor da escala: regras, conferência e geração. Não depende de tela nem de banco. */
(function (raiz) {
  "use strict";
  const DIAS = 28;
  const SEM = ["SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"];

  // ---------- datas (sempre em UTC para não sofrer com fuso) ----------
  const paraData = (iso) => { const [a, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d)); };
  const paraIso = (dt) => dt.toISOString().slice(0, 10);
  const somaDias = (iso, n) => { const d = paraData(iso); d.setUTCDate(d.getUTCDate() + n); return paraIso(d); };
  const difDias = (a, b) => Math.round((paraData(b) - paraData(a)) / 864e5);
  const br = (iso) => iso.slice(8, 10) + "/" + iso.slice(5, 7);

  // ---------- medidas de um padrão de 28 dias ("1" = folga) ----------
  function medir(f) {
    const s = [...f].map(Number);
    const r = { porSemana: [0, 0, 0, 0], sab: 0, dom: 0, sabDom: 0, sexSab: 0, domSeg: 0, semanaSabDom: -1 };
    for (let i = 0; i < DIAS; i++) if (s[i]) r.porSemana[(i / 7) | 0]++;
    for (let w = 0; w < 4; w++) {
      const b = w * 7;
      r.sab += s[b + 5]; r.dom += s[b + 6];
      if (s[b + 5] && s[b + 6]) { r.sabDom++; r.semanaSabDom = w; }
      if (s[b + 4] && s[b + 5]) r.sexSab++;
      if (w < 3 && s[b + 6] && s[b + 7]) r.domSeg++;
    }
    r.total = s.reduce((a, b) => a + b, 0);
    let c = 0, m = 0; for (const x of s) { c = x ? 0 : c + 1; if (c > m) m = c; }
    r.maiorSeq = m;
    return r;
  }

  // Sequências (trabalho/folga) do trecho, com os ciclos vizinhos emendados
  function sequencias(txt) {
    const out = []; let i = 0;
    while (i < txt.length) { let j = i; while (j < txt.length && txt[j] === txt[i]) j++; out.push({ folga: txt[i] === "1", ini: i, fim: j - 1, n: j - i }); i = j; }
    return out;
  }

  /* Confere uma linha. Devolve [{texto, dias:[índices]}]. antes/depois = folgas do ciclo vizinho (ou ""). */
  function conferir(folgas, regra, antes, depois) {
    antes = antes || ""; depois = depois || "";
    const p = [], m = medir(folgas), at = (w, d) => folgas[w * 7 + d] === "1";
    m.porSemana.forEach((n, w) => { if (n !== 2) p.push({ texto: `${w + 1}ª semana com ${n} folga${n === 1 ? "" : "s"} (devem ser 2)`, dias: [] }); });
    const txt = antes + folgas + depois, o = antes.length;
    for (const q of sequencias(txt)) {
      const a = Math.max(q.ini, o), b = Math.min(q.fim, o + DIAS - 1);
      if (a > b) {
        // dia solto que fica todo no ciclo vizinho, mas é criado pela folga que começa/termina neste
        if (!q.folga && q.n < 2 && q.ini > 0 && q.fim < txt.length - 1) {
          if (q.fim === o - 1) p.push({ texto: "último dia do ciclo anterior fica isolado entre folgas (mínimo 2 dias de trabalho)", dias: [0] });
          else if (q.ini === o + DIAS) p.push({ texto: "primeiro dia do próximo ciclo fica isolado entre folgas (mínimo 2 dias de trabalho)", dias: [DIAS - 1] });
        }
        continue;
      }
      const dias = []; for (let i = a; i <= b; i++) dias.push(i - o);
      const naPonta = q.ini === 0 || q.fim === txt.length - 1;
      if (q.folga) { if (q.n > 2) p.push({ texto: `${q.n} folgas seguidas (máximo 2)`, dias }); }
      else if (q.n > 5) p.push({ texto: `${q.n} dias seguidos de trabalho (máximo 5)`, dias });
      else if (q.n < 2 && !naPonta) p.push({ texto: "1 dia de trabalho isolado entre folgas (mínimo 2)", dias });
    }
    // domingos: ao menos 1 de folga a cada 4 semanas, contando os ciclos vizinhos
    { let ini = -1; const nd = txt.length / 7;
      for (let k = 0; k <= nd; k++) {
        if (k < nd && txt[k * 7 + 6] === "0") { if (ini < 0) ini = k; continue; }
        if (ini >= 0 && k - ini > 3 && k * 7 > o && ini * 7 < o + DIAS) p.push({ texto: `${k - ini} domingos seguidos de trabalho (deve folgar ao menos 1 a cada 4 semanas)`, dias: [6, 13, 20, 27].filter((d) => d + o >= ini * 7 && d + o < k * 7) });
        ini = -1;
      } }
    for (let w = 0; w < 4; w++) {
      const b = w * 7;
      if (regra === "revezamento") {
        if (!at(w, 6)) p.push({ texto: `trabalha no domingo da ${w + 1}ª semana (este turno folga todo domingo)`, dias: [b + 6] });
        if (m.porSemana[w] === 2 && at(w, 6) && !at(w, 5) && !at(w, 2)) p.push({ texto: `trabalha no sábado da ${w + 1}ª semana e deveria folgar na quarta`, dias: [b + 2] });
      } else {
        const u = [0, 1, 2, 3, 4].filter((d) => at(w, d));
        if (u.length === 2 && u[1] - u[0] !== 1) p.push({ texto: `folgas em dias úteis separadas na ${w + 1}ª semana (devem ser seguidas)`, dias: u.map((d) => b + d) });
      }
    }
    if (regra !== "revezamento") {
      if (m.sab !== 2) p.push({ texto: `${m.sab} sábado(s) de folga no ciclo (devem ser 2)`, dias: [] });
      if (m.dom !== 2) p.push({ texto: `${m.dom} domingo(s) de folga no ciclo (devem ser 2)`, dias: [] });
      if (m.sabDom !== 1) p.push({ texto: `${m.sabDom} fim(ns) de semana completo(s) de folga (deve ser 1)`, dias: [] });
    }
    return p;
  }

  /* Conferência do turno de revezamento: no sábado só 1 (metade) trabalha */
  function conferirGrupo(linhas) {
    const p = [], g = {};
    linhas.filter((l) => l.regra === "revezamento").forEach((l) => (g[l.turno] = g[l.turno] || []).push(l));
    for (const t in g) {
      if (g[t].length < 2) continue;
      const lo = Math.floor(g[t].length / 2), hi = Math.ceil(g[t].length / 2);
      for (let w = 0; w < 4; w++) {
        const n = g[t].filter((l) => l.folgas[w * 7 + 5] === "0").length;
        if (n < lo || n > hi) p.push({ texto: `Turno ${t}: ${n} trabalhando no sábado da ${w + 1}ª semana (deve ser ${lo === hi ? lo : lo + " ou " + hi})` });
      }
    }
    return p;
  }

  // ---------- lei: EC 141/2026 (fim da 6x1) e CLT ----------
  const LEI = { inicio: "2026-12-16", fim42: "2027-12-15", definitivo: "2027-12-16" };
  // limites, em minutos, válidos na data
  const limites = (iso) => (iso >= LEI.definitivo ? { semana: 2400, dia: 480 } : iso >= LEI.inicio ? { semana: 2520, dia: 504 } : { semana: 2640, dia: 600 });
  const hm = (m) => Math.floor(Math.round(m) / 60) + "h" + String(Math.round(m) % 60).padStart(2, "0");

  /* Lê "05:00 - 09:00   10:08 - 14:30". dia = jornada legal, com a hora noturna (22h às 5h) de 52min30s.
     comProrrogacao = idem, estendendo a hora reduzida ao trecho após as 5h (Súmula 60, II, do TST). */
  function jornada(horario) {
    const ps = [...String(horario).matchAll(/(\d{1,2}):(\d{2})\s*(?:-|–|às|a)\s*(\d{1,2}):(\d{2})/g)].map((x) => [+x[1] * 60 + +x[2], +x[3] * 60 + +x[4]]);
    if (!ps.length || ps.flat().some((x) => x > 1440)) return null;
    let ant = -1; for (const p of ps) { while (p[0] < ant) p[0] += 1440; while (p[1] <= p[0]) p[1] += 1440; ant = p[1]; }
    let relogio = 0, dia = 0, pro = 0, noite = 0, depois = 0;
    for (const [a, b] of ps) for (let m = a; m < b; m++) { const h = m % 1440; relogio++; if (h >= 1320 || h < 300) noite++; else if (m >= 1740 || (a < 300 && m < 1440)) { if (noite) depois++; } }
    dia = relogio - noite + (noite * 60) / 52.5; pro = noite && depois ? dia - depois + (depois * 60) / 52.5 : dia;
    let intervalo = 0; for (let i = 1; i < ps.length; i++) intervalo += ps[i][0] - ps[i - 1][1];
    return { relogio, dia, comProrrogacao: pro, intervalo, ini: ps[0][0], fim: ps[ps.length - 1][1], entre: 1440 + ps[0][0] - ps[ps.length - 1][1] };
  }

  // Confere um horário (5 dias por semana) nos limites da data
  function conferirHorario(horario, iso) {
    const j = jornada(horario), L = limites(iso), e = [], at = [];
    if (!j) return { j: null, erros: ["horário não reconhecido; use 08:00 - 12:00   13:08 - 17:30"], atencao: [] };
    if (j.dia > L.dia + 0.01) e.push(`${hm(j.dia)} por dia (limite ${hm(L.dia)})`);
    if (j.dia * 5 > L.semana + 0.01) e.push(`${hm(j.dia * 5)} por semana (limite ${hm(L.semana)})`);
    if (j.relogio > 360 && j.intervalo < 60) e.push(`intervalo de ${j.intervalo} min (mínimo 1 hora)`);
    if (j.intervalo > 120) at.push(`intervalo de ${hm(j.intervalo)}; acima de 2h exige acordo`);
    if (j.entre < 660) e.push(`${hm(j.entre)} de descanso entre um dia e outro (mínimo 11h)`);
    if (!e.length && j.comProrrogacao > j.dia && (j.comProrrogacao > L.dia + 0.01 || j.comProrrogacao * 5 > L.semana + 0.01)) at.push(`contando também o trecho após as 5h como hora noturna reduzida (Súmula 60 do TST), dá ${hm(j.comProrrogacao)} por dia e ${hm(j.comProrrogacao * 5)} por semana, acima do limite. Confirmar com o DP`);
    return { j, erros: e, atencao: at };
  }

  /* O que infringe a lei em um ciclo: [{texto, posto, dias}]. antes/depois = {posto: linha} dos ciclos vizinhos */
  function conferirLei(linhas, inicio, antes, depois) {
    const p = [], fim = somaDias(inicio, DIAS - 1); antes = antes || {}; depois = depois || {};
    if (fim < LEI.inicio) return p;
    const vistos = new Set();
    for (const l of linhas) {
      if (!vistos.has(l.turno + l.horario)) { vistos.add(l.turno + l.horario); conferirHorario(l.horario, fim).erros.forEach((t) => p.push({ texto: `Horário do turno ${l.turno}: ${t}`, dias: [] })); }
      const a = antes[l.posto], d = depois[l.posto], quem = `${l.nome} (posto ${l.posto})`, o = a ? DIAS : 0;
      medir(l.folgas).porSemana.forEach((n, w) => { if (n < 2 && somaDias(inicio, w * 7 + 6) >= LEI.inicio) p.push({ texto: `${quem}: ${n} folga na ${w + 1}ª semana (a lei exige 2)`, posto: l.posto, dias: [] }); });
      for (const q of sequencias((a ? a.folgas : "") + l.folgas + (d ? d.folgas : ""))) {
        const x = Math.max(q.ini, o), y = Math.min(q.fim, o + DIAS - 1);
        if (!q.folga && q.n > 6 && x <= y) { const dias = []; for (let i = x; i <= y; i++) dias.push(i - o); p.push({ texto: `${quem}: ${q.n} dias seguidos sem folga (a lei permite até 6)`, posto: l.posto, dias }); }
      }
      if (a && a.horario !== l.horario && a.folgas[27] === "0" && l.folgas[0] === "0") {
        const ja = jornada(a.horario), jl = jornada(l.horario);
        if (ja && jl && 1440 + jl.ini - ja.fim < 660) p.push({ texto: `${quem}: menos de 11h de descanso na troca de turno em ${br(inicio)}`, posto: l.posto, dias: [0] });
      }
    }
    return p;
  }

  // ---------- todos os padrões válidos do Comercial ----------
  let cache = null;
  function padroesComercial() {
    if (cache) return cache;
    const semanas = [];
    for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) {
      if (b < 5 && b - a !== 1) continue;
      let s = ""; for (let d = 0; d < 7; d++) s += d === a || d === b ? "1" : "0"; semanas.push(s);
    }
    cache = [];
    for (const a of semanas) for (const b of semanas) for (const c of semanas) for (const d of semanas) {
      const f = a + b + c + d;
      if (!conferir(f, "comercial").length) cache.push({ f, m: medir(f), dias: [...f].map((x, i) => (x === "1" ? i : -1)).filter((i) => i >= 0) });
    }
    return cache;
  }

  function sorteador(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /* Gera um ciclo. equipe: [{posto,nome,matricula,turno,horario,regra}]
     antes/depois: { posto: folgas } dos ciclos vizinhos. Devolve linhas com folgas. */
  function gerar(equipe, antes, depois, seed) {
    antes = antes || {}; depois = depois || {};
    const rnd = sorteador(seed == null ? 1 : seed);
    const res = {}, avisos = [];

    // 1º e 2º turno: semana "quarta+domingo" e semana "sábado+domingo", alternando
    const grupos = {};
    equipe.filter((e) => e.regra === "revezamento").forEach((e) => (grupos[e.turno] = grupos[e.turno] || []).push(e));
    for (const t in grupos) {
      const g = grupos[t], juntos = Math.floor(g.length / 2);
      // quem trabalhou no último sábado começa folgando sábado+domingo
      const nota = (e, i) => { const a = antes[e.posto]; return a ? (a[26] === "0" ? 0 : 2) + i / 100 : 1 + i / 100; };
      const ordem = g.map((e, i) => [nota(e, i), e]).sort((x, y) => x[0] - y[0]);
      const comecam = g.length === 1 ? (ordem[0][0] < 1 ? 1 : 0) : g.length % 2 && ordem.filter((o) => o[0] < 1).length > juntos ? juntos + 1 : juntos;
      ordem.forEach(([, e], i) => {
        let f = ""; for (let w = 0; w < 4; w++) f += (w % 2 === 0) === (i < comecam) ? "0000011" : "0010001";
        res[e.posto] = f;
      });
    }

    // Comercial (e demais turnos com a mesma regra)
    const com = equipe.filter((e) => e.regra !== "revezamento"), n = com.length;
    if (n) {
      const todos = padroesComercial();
      const op = com.map((e) => {
        const a = antes[e.posto] || "", d = depois[e.posto] || "";
        let c = todos.filter((p) => !conferir(p.f, "comercial", a, d).length);
        if (!c.length) c = todos.filter((p) => !conferir(p.f, "comercial", a, "").length);
        if (!c.length) { c = todos; avisos.push(`${e.nome}: não há padrão que emende com o ciclo anterior; confira a virada.`); }
        const ma = a ? medir(a) : null;
        return c.map((p) => {
          const domSeg = p.m.domSeg + (a && a[27] === "1" && p.f[0] === "1" ? 1 : 0);
          let custo = 0;
          // além do sáb+dom, cada um ganha sex+sáb ou dom+seg, revezando
          if (!p.m.sexSab && !domSeg) custo += 6;
          if (ma && ma.sexSab && p.m.sexSab) custo += 1.5;
          if (ma && ma.domSeg && domSeg) custo += 1.5;
          // não deixar passar tempo demais entre dois fins de semana completos
          if (ma && ma.semanaSabDom >= 0) custo += 1.5 * Math.max(0, 4 - ma.semanaSabDom + p.m.semanaSabDom - 5);
          if (p.f === a) custo += 3;
          return { p, custo };
        });
      });
      const alvo = Array.from({ length: DIAS }, (_, i) => (i % 7 > 4 ? n / 2 : (2 * n - n) / 5));
      const peso = (i) => (i % 7 > 4 ? 4 : 1.5);
      let melhor = null, melhorC = Infinity;
      for (let r = 0; r < 4; r++) {
        const esc = op.map((c) => c[(rnd() * c.length) | 0]), q = new Array(DIAS).fill(0);
        esc.forEach((c) => c.p.dias.forEach((d) => q[d]++));
        let C = esc.reduce((s, c) => s + c.custo, 0); for (let i = 0; i < DIAS; i++) C += peso(i) * (q[i] - alvo[i]) ** 2;
        const passos = 50000;
        for (let k = 0; k < passos; k++) {
          const T = 8 * Math.pow(0.004, k / passos), i = (rnd() * n) | 0, novo = op[i][(rnd() * op[i].length) | 0], v = esc[i];
          if (novo === v) continue;
          let D = novo.custo - v.custo;
          for (const d of v.p.dias) { D += peso(d) * (1 - 2 * (q[d] - alvo[d])); q[d]--; }
          for (const d of novo.p.dias) { D += peso(d) * (1 + 2 * (q[d] - alvo[d])); q[d]++; }
          if (D <= 0 || rnd() < Math.exp(-D / T)) { esc[i] = novo; C += D; if (C < melhorC - 1e-9) { melhorC = C; melhor = esc.slice(); } }
          else { for (const d of novo.p.dias) q[d]--; for (const d of v.p.dias) q[d]++; }
        }
        if (!melhor) melhor = esc.slice();
      }
      com.forEach((e, i) => (res[e.posto] = melhor[i].p.f));
    }
    return { linhas: equipe.map((e) => ({ posto: e.posto, nome: e.nome, matricula: e.matricula, turno: e.turno, horario: e.horario, regra: e.regra, folgas: res[e.posto] })), avisos };
  }

  raiz.Regras = { DIAS, SEM, paraData, somaDias, difDias, br, medir, conferir, conferirGrupo, LEI, hm, jornada, conferirHorario, conferirLei, gerar, padroesComercial };
  if (typeof module !== "undefined") module.exports = raiz.Regras;
})(typeof window !== "undefined" ? window : globalThis);
