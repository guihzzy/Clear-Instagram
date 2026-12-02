// ==UserScript==
// @name             Instagram - Limpar Mensagens DM
// @version          3.2
// @description      Script para remover todas as mensagens enviadas em uma conversa do Instagram
// @author           guihzzy
// @license          MIT
// @namespace        https://github.com/guihzzy/Clear-Instagram
// @homepageURL      https://github.com/guihzzy/Clear-Instagram
// @supportURL       https://github.com/guihzzy/Clear-Instagram/issues
// @downloadURL      https://raw.githubusercontent.com/guihzzy/Clear-Instagram/main/instagram-limpar-mensagens.user.js
// @updateURL        https://raw.githubusercontent.com/guihzzy/Clear-Instagram/main/instagram-limpar-mensagens.user.js
// @copyright        2026, guihzzy
// @icon             https://www.instagram.com/favicon.ico
// @match            https://*.instagram.com/*
// @run-at           document-idle
// ==/UserScript==

(function () {
  "use strict";

  // ========== CONFIGURAÇÕES ==========
  const CONFIG = {
    tempoLimiteMs: 10000,
    intervaloAcaoMs: 150,
    tempoEsperaNovas: 60000,
    tempoEsperaTopoMs: 5000,
    pausaRolagem: 250,
    debugMode: false, 
  };

  // ========== SELETORES ==========
  const SELETORES = {
    conversa: [
      '[aria-label^="Messages in conversation with"]',
      '[aria-label*="Messages in conversation with"]',
      '[aria-label^="Mensagens na conversa com"]',
      '[aria-label*="Mensagens na conversa com"]',
      '[aria-label^="Conversation with"]',
      '[aria-label*="Conversation with"]',
      '[aria-label^="Conversa com"]',
      '[aria-label*="Conversa com"]',
    ].join(","),
    linhaMsg: [
      '[role="group"][tabindex="-1"]',
      'div[role="group"]',
      'div[role="row"]',
      '[role="gridcell"]',
    ].join(","),
    botaoCurtir:
      'div[role="button"][aria-label="Double tap to like"], div[role="button"][aria-label="Toque duas vezes para curtir"]',
    iconeMais:
      'svg[aria-label^="See more options for message"], svg[aria-label^="Ver mais opções da mensagem"]',
    linkPerfil:
      'a[aria-label^="Open the profile page of"], a[aria-label^="Abrir a página do perfil de"], a[role="link"][href^="/"]',
  };

  const TEXTOS_DESFAZER = [
    "unsend",
    "desfazer envio",
    "desfazer",
    "cancelar envio",
    "anular envio",
    "retirar",
    "retirar mensagem",
  ];

  // ========== ESTADO GLOBAL ==========
  const estado = {
    ativo: false,
    controladorAbortar: null,
    desbloqueadorInteracao: null,
    estadoRolagem: null,
    funcoesLimpeza: [],
    totalRemovidas: 0,
    urlAnterior: window.location.href,
  };

  // ========== UTILITÁRIOS ==========
  const Utils = {
    aguardar: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),

    normalizar: (texto) =>
      (texto || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim(),

    pausaAcao: () => Utils.aguardar(CONFIG.intervaloAcaoMs),

    log: (...args) => {
      if (CONFIG.debugMode) {
        console.log("[DM Cleaner]", ...args);
      }
    },

    comAbortar: (promessa, sinal, rotulo = "operação") =>
      new Promise((resolver, rejeitar) => {
        if (sinal?.aborted) return rejeitar(new Error(`Abortado: ${rotulo}`));

        const aoAbortar = () => rejeitar(new Error(`Abortado: ${rotulo}`));
        sinal?.addEventListener("abort", aoAbortar, { once: true });

        promessa.then(
          (resultado) => {
            sinal?.removeEventListener("abort", aoAbortar);
            resolver(resultado);
          },
          (erro) => {
            sinal?.removeEventListener("abort", aoAbortar);
            rejeitar(erro);
          }
        );
      }),

    comTempoLimite: (promessa, ms, sinal, rotulo) =>
      Promise.race([
        Utils.comAbortar(promessa, sinal, rotulo),
        new Promise((_, rejeitar) =>
          setTimeout(
            () => rejeitar(new Error(`Tempo esgotado aguardando: ${rotulo}`)),
            ms
          )
        ),
      ]),
  };

  // ========== OBSERVADORES DOM ==========
  const Observadores = {
    aguardarSeletor(seletor, opcoes = {}) {
      const { raiz = document, sinal, rotulo = seletor } = opcoes;
      const encontrado = raiz.querySelector(seletor);
      if (encontrado) return Promise.resolve(encontrado);

      return new Promise((resolver, rejeitar) => {
        if (sinal?.aborted) return rejeitar(new Error(`Abortado: ${rotulo}`));

        const obs = new MutationObserver(() => {
          const elemento = raiz.querySelector(seletor);
          if (elemento) {
            obs.disconnect();
            resolver(elemento);
          }
        });

        obs.observe(raiz, { childList: true, subtree: true });

        const aoAbortar = () => {
          obs.disconnect();
          rejeitar(new Error(`Abortado: ${rotulo}`));
        };

        sinal?.addEventListener("abort", aoAbortar, { once: true });
        estado.funcoesLimpeza.push(() => {
          try {
            obs.disconnect();
          } catch {}
          sinal?.removeEventListener?.("abort", aoAbortar);
        });
      });
    },

    aguardarCorrespondencia(opcoes = {}) {
      const {
        raiz = document,
        corresponde,
        sinal,
        rotulo = "correspondência",
      } = opcoes;

      const escanear = (no) => {
        if (no instanceof Element && corresponde(no)) return no;
        if (!(no instanceof Element) || !no.querySelectorAll) return null;

        for (const el of no.querySelectorAll("*")) {
          if (corresponde(el)) return el;
        }
        return null;
      };

      const agora = escanear(raiz);
      if (agora) return Promise.resolve(agora);

      return new Promise((resolver, rejeitar) => {
        if (sinal?.aborted) return rejeitar(new Error(`Abortado: ${rotulo}`));

        const obs = new MutationObserver((mutacoes) => {
          for (const mut of mutacoes) {
            for (const no of mut.addedNodes) {
              const encontrado = escanear(no);
              if (encontrado) {
                obs.disconnect();
                resolver(encontrado);
                return;
              }
            }
          }
        });

        obs.observe(raiz, { childList: true, subtree: true });

        const aoAbortar = () => {
          obs.disconnect();
          rejeitar(new Error(`Abortado: ${rotulo}`));
        };

        sinal?.addEventListener("abort", aoAbortar, { once: true });
        estado.funcoesLimpeza.push(() => {
          try {
            obs.disconnect();
          } catch {}
          sinal?.removeEventListener?.("abort", aoAbortar);
        });
      });
    },

    aguardarRemocao(no, opcoes = {}) {
      const { raiz = document, sinal, rotulo = "remoção" } = opcoes;
      if (!no || !no.isConnected) return Promise.resolve(true);

      return new Promise((resolver, rejeitar) => {
        if (sinal?.aborted) return rejeitar(new Error(`Abortado: ${rotulo}`));

        const obs = new MutationObserver(() => {
          if (!no.isConnected) {
            obs.disconnect();
            resolver(true);
          }
        });

        obs.observe(raiz, { childList: true, subtree: true });

        const aoAbortar = () => {
          obs.disconnect();
          rejeitar(new Error(`Abortado: ${rotulo}`));
        };

        sinal?.addEventListener("abort", aoAbortar, { once: true });
        estado.funcoesLimpeza.push(() => {
          try {
            obs.disconnect();
          } catch {}
          sinal?.removeEventListener?.("abort", aoAbortar);
        });
      });
    },
  };

  // ========== MANIPULAÇÃO DOM ==========
  const DOM = {
    _rolagemCache: null,
    _roladorCache: null,
    _containersCache: new WeakMap(),

    ehRolavel(elemento) {
      if (!elemento || elemento.nodeType !== 1) return false;
      const { overflowY } = getComputedStyle(elemento);
      return (
        overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay"
      );
    },

    // Sobra real de conteúdo. É isso que decide se um elemento pode rolar —
    // overflowY no CSS pode ser "hidden"/"clip" e ainda assim ter scrollTop.
    temSobra(elemento) {
      if (!elemento || elemento.nodeType !== 1) return false;
      return elemento.scrollHeight - elemento.clientHeight > 30;
    },

    // Em column-reverse o scrollTop é 0 no FUNDO (mensagem mais nova) e
    // fica negativo conforme sobe. É o layout que o Direct usa.
    ehReverso(elemento) {
      if (!elemento || elemento.nodeType !== 1) return false;
      if (elemento.scrollTop < 0) return true;
      return getComputedStyle(elemento).flexDirection === "column-reverse";
    },

    localizarComposer() {
      const candidatos = [
        '[contenteditable="true"][role="textbox"]',
        'div[contenteditable="true"]',
        '[role="textbox"][contenteditable="true"]',
        '[contenteditable="true"][aria-label]',
        '[contenteditable]:not([contenteditable="false"])',
        "textarea[placeholder]",
      ];

      for (const seletor of candidatos) {
        for (const el of document.querySelectorAll(seletor)) {
          if (el.getClientRects().length) return el;
        }
      }

      return null;
    },

    localizarRolagemPeloComposer() {
      if (DOM._rolagemCache?.isConnected && DOM.temSobra(DOM._rolagemCache)) {
        return DOM._rolagemCache;
      }
      DOM._rolagemCache = null;

      const composer = DOM.localizarComposer();
      if (!composer) return null;

      let atual = composer.parentElement;
      let reserva = null;

      for (
        let nivel = 0;
        atual && atual !== document.documentElement && nivel < 30;
        nivel++
      ) {
        // Só vale se o elemento realmente tiver conteúdo sobrando. Antes o
        // script aceitava qualquer ancestral com overflow:auto e travava num
        // elemento de 968/968 que nunca rolava.
        if (DOM.temSobra(atual) && atual.clientHeight >= 120) {
          if (DOM.ehRolavel(atual)) {
            DOM._rolagemCache = atual;
            return atual;
          }
          if (!reserva) reserva = atual;
        }

        atual = atual.parentElement;
      }

      if (reserva) DOM._rolagemCache = reserva;
      return reserva;
    },

    localizarRolagemPorMensagens() {
      const linhas = document.querySelectorAll(
        'div[role="row"], [role="gridcell"]'
      );

      for (const linha of linhas) {
        if (!linha.getClientRects().length) continue;
        if (!DOM.temConteudoMensagem(linha)) continue;

        let atual = linha.parentElement;

        for (let nivel = 0; atual && atual !== document.body && nivel < 15; nivel++) {
          if (DOM.ehRolavel(atual) && atual.clientHeight >= 120) return atual;
          atual = atual.parentElement;
        }
      }

      return null;
    },

    obterRaizConversa() {
      return (
        DOM.localizarRolagemPeloComposer() ||
        document.querySelector(SELETORES.conversa) ||
        DOM.localizarRolagemPorMensagens() ||
        document.querySelector('main, [role="main"]') ||
        document.body
      );
    },

    async aguardarRaizConversa(sinal) {
      const inicio = Date.now();

      while (Date.now() - inicio < CONFIG.tempoLimiteMs) {
        if (sinal?.aborted) {
          throw new Error("Abortado: container da conversa");
        }

        const raiz = DOM.obterRaizConversa();
        if (raiz && raiz !== document.body) {
          Utils.log("Raiz da conversa:", {
            tag: raiz.tagName,
            classe: (raiz.className || "").toString().slice(0, 80),
          });
          return raiz;
        }

        await Utils.aguardar(150);
      }

      Utils.log(
        "Container da conversa não encontrado; seguindo com document.body."
      );
      return document.body;
    },

    temConteudoMensagem(elemento) {
      if (!elemento || elemento.nodeType !== 1) return false;

      return !!(
        elemento.querySelector(
          '[role="group"], [role="gridcell"], [role="row"], [role="presentation"], [role="none"], img, video, canvas'
        ) || (elemento.textContent || "").trim().length
      );
    },

    elementoVisivel(elemento) {
      if (!elemento || !elemento.getClientRects().length) return false;

      if (typeof elemento.checkVisibility === "function") {
        return elemento.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
          contentVisibilityAuto: true,
        });
      }

      return getComputedStyle(elemento).opacity !== "0";
    },

    localizarContainerMensagens(rolagem) {
      const cache = DOM._containersCache.get(rolagem);
      if (cache?.isConnected) return cache;

      let melhor = null;
      let melhorPontuacao = 0;
      let melhorProfundidade = -1;

      const visitar = (el, profundidade) => {
        if (profundidade > 8) return;

        const filhos = Array.from(el.children);

        if (filhos.length >= 2) {
          const divs = filhos.filter((f) => f.tagName === "DIV").length;
          const ricos = filhos.filter((f) => DOM.temConteudoMensagem(f)).length;
          const pontuacao = divs + ricos;

          if (
            divs >= 1 &&
            pontuacao >= 2 &&
            (pontuacao > melhorPontuacao ||
              (pontuacao === melhorPontuacao &&
                profundidade > melhorProfundidade))
          ) {
            melhor = el;
            melhorPontuacao = pontuacao;
            melhorProfundidade = profundidade;
          }
        }

        for (const filho of filhos) visitar(filho, profundidade + 1);
      };

      visitar(rolagem, 0);

      if (melhor) {
        DOM._containersCache.set(rolagem, melhor);
        return melhor;
      }

      return rolagem;
    },

    obterLinhasMensagens(raiz) {
      const escopo = raiz || document;

      const coletar = (seletor) =>
        Array.from(escopo.querySelectorAll(seletor)).filter(
          (el) => DOM.elementoVisivel(el) && DOM.temConteudoMensagem(el)
        );

      let linhas = coletar('[role="group"][tabindex="-1"]');

      if (!linhas.length) {
        linhas = coletar('div[role="group"], [role="group"]');
      }

      if (!linhas.length) {
        linhas = coletar('div[role="row"], [role="gridcell"]');
      }

      if (!linhas.length) {
        const composer = DOM.localizarComposer();
        const rolagem =
          DOM.localizarRolagemPeloComposer() ||
          (DOM.ehRolavel(escopo) ? escopo : null);
        const container = rolagem
          ? DOM.localizarContainerMensagens(rolagem)
          : DOM.localizarContainerMensagens(escopo);

        linhas = Array.from(container?.children || []).filter(
          (el) =>
            (!composer || (el !== composer && !el.contains(composer))) &&
            DOM.elementoVisivel(el) &&
            DOM.temConteudoMensagem(el)
        );
      }

      if (!linhas.length) return [];

      // Grupos aninhados: fica só com o mais externo de cada árvore.
      const conjunto = new Set(linhas);
      return linhas.filter((el) => {
        let pai = el.parentElement;
        for (let nivel = 0; pai && nivel < 20; nivel++) {
          if (conjunto.has(pai)) return false;
          pai = pai.parentElement;
        }
        return true;
      });
    },

    obterLinhasBrutas(raiz) {
      const escopo = raiz || document;

      const coletar = (seletor) =>
        Array.from(escopo.querySelectorAll(seletor)).filter(
          (el) => el.getClientRects().length && DOM.temConteudoMensagem(el)
        );

      let linhas = coletar('[role="group"][tabindex="-1"]');

      if (!linhas.length) linhas = coletar('div[role="group"], [role="group"]');
      if (!linhas.length) linhas = coletar('div[role="row"], [role="gridcell"]');

      if (!linhas.length) return DOM.obterLinhasMensagens(raiz);

      const conjunto = new Set(linhas);
      return linhas.filter((el) => {
        let pai = el.parentElement;
        for (let nivel = 0; pai && nivel < 20; nivel++) {
          if (conjunto.has(pai)) return false;
          pai = pai.parentElement;
        }
        return true;
      });
    },

    obterLinhaMaisAntiga(raiz) {
      const escopo = raiz || document;

      const candidatos = escopo.querySelectorAll(
        '[role="group"][tabindex="-1"], div[role="group"], div[role="row"]'
      );

      for (const el of candidatos) {
        if (!el.getClientRects().length) continue;
        if (!DOM.temConteudoMensagem(el)) continue;
        return el;
      }

      return null;
    },

    relatorioRolagem(linhas) {
      const referencia =
        linhas?.[0] || DOM.obterLinhaMaisAntiga(document);

      if (!referencia) return { erro: "nenhuma linha de mensagem" };

      const ancestrais = [];
      let atual = referencia.parentElement;

      for (let nivel = 0; atual && nivel < 30; nivel++) {
        const estilos = getComputedStyle(atual);
        ancestrais.push({
          tag: atual.tagName,
          classe: (atual.className || "").toString().slice(0, 40),
          overflowY: estilos.overflowY,
          scrollTop: Math.round(atual.scrollTop),
          scrollHeight: atual.scrollHeight,
          clientHeight: atual.clientHeight,
          sobra: atual.scrollHeight - atual.clientHeight,
        });
        atual = atual.parentElement;
      }

      return { linhas: linhas?.length ?? null, ancestrais };
    },

    obterLinhaAcimaDaVisao(linhas, rolagem, painel) {
      if (!linhas?.length) return null;

      // Se o rolador escolhido realmente tem sobra, a borda dele é o limite
      // certo. Se não tem (caso do painel 968/968), o limite é o topo do
      // painel de mensagens — é ali que as linhas antigas ficam recortadas.
      const roladorReal = rolagem && DOM.temSobra(rolagem);
      const retanguloRolador = roladorReal
        ? rolagem.getBoundingClientRect()
        : null;
      const retanguloPainel =
        painel && painel !== document.body
          ? painel.getBoundingClientRect()
          : null;

      const topo = retanguloRolador
        ? retanguloRolador.top
        : Math.max(0, retanguloPainel ? retanguloPainel.top : 0);

      const altura = retanguloRolador
        ? rolagem.clientHeight
        : Math.max(160, window.innerHeight - topo - 90);

      const alvoDesejado = topo - altura * 0.6;

      let alvo = null;
      let menorDistancia = Infinity;

      for (const linha of linhas) {
        const retangulo = linha.getBoundingClientRect();
        if (!retangulo.height) continue;
        if (retangulo.bottom > topo + 2) continue;

        const distancia = Math.abs(retangulo.bottom - alvoDesejado);
        if (distancia < menorDistancia) {
          menorDistancia = distancia;
          alvo = linha;
        }
      }

      return alvo;
    },

    // A mensagem mais antiga é a que está mais acima na tela, não a primeira
    // do DOM — em column-reverse o DOM pode estar invertido em relação à tela.
    maisAoTopo(linhas) {
      let alvo = null;
      let menorTopo = Infinity;

      for (const linha of linhas || []) {
        const retangulo = linha.getBoundingClientRect();
        if (!retangulo.height) continue;
        if (retangulo.top < menorTopo) {
          menorTopo = retangulo.top;
          alvo = linha;
        }
      }

      return alvo;
    },

    ehMensagemPropria(linha) {
      const texto = (linha.innerText || "").trim();

      if (
        texto.includes("Unsupported message") ||
        texto.includes("Mensagem não compatível") ||
        texto.includes("You unsent a message") ||
        texto.includes("Você desfez o envio") ||
        texto.includes("Anulaste o envio")
      ) {
        return false;
      }

      if (
        linha.querySelector(
          'a[aria-label^="Open the profile page of"], a[aria-label^="Abrir a página do perfil de"]'
        )
      ) {
        return false;
      }

      const retanguloLinha = linha.getBoundingClientRect();
      if (retanguloLinha.width < 100) return false;

      for (const link of linha.querySelectorAll('a[role="link"][href^="/"]')) {
        const rLink = link.getBoundingClientRect();
        if (
          rLink.width > 0 &&
          rLink.width <= 64 &&
          rLink.left - retanguloLinha.left < 72
        ) {
          return false;
        }
      }

      const apresentacao = linha.querySelector('[role="presentation"]');
      if (apresentacao) {
        const classe =
          typeof apresentacao.className === "string" ? apresentacao.className : "";
        if (classe.includes("x5slmwz")) return true;
      }

      for (const el of linha.querySelectorAll("div")) {
        const retangulo = el.getBoundingClientRect();
        if (retangulo.width < 20 || retangulo.height < 16) continue;
        if (retangulo.width > retanguloLinha.width * 0.85) continue;
        if (
          el.querySelector?.('[aria-haspopup="menu"]') &&
          !(el.innerText || "").trim()
        ) {
          continue;
        }

        const margemEsquerda = retangulo.left - retanguloLinha.left;
        const margemDireita = retanguloLinha.right - retangulo.right;
        const colaNaDireita = margemDireita < 24;
        const alinhadoDireita =
          margemEsquerda > Math.max(60, margemDireita + 24);

        if (colaNaDireita && alinhadoDireita) return true;
      }

      if (linha.querySelector(SELETORES.botaoCurtir)) return true;

      for (const el of [linha, ...linha.querySelectorAll("div")]) {
        if (getComputedStyle(el).justifyContent === "flex-end") return true;
      }

      return false;
    },

    dispararHover(elemento) {
      if (!elemento) return;

      const alvos = [elemento, ...elemento.querySelectorAll("*")].slice(0, 120);

      for (const alvo of alvos) {
        const retangulo = alvo.getBoundingClientRect();
        const opcoes = {
          bubbles: true,
          cancelable: true,
          clientX: retangulo.left + retangulo.width / 2,
          clientY: retangulo.top + retangulo.height / 2,
          pointerId: 1,
          pointerType: "mouse",
        };

        try {
          alvo.dispatchEvent(
            new PointerEvent("pointerenter", { ...opcoes, bubbles: false })
          );
          alvo.dispatchEvent(new PointerEvent("pointerover", opcoes));
          alvo.dispatchEvent(new PointerEvent("pointermove", opcoes));
        } catch {}

        try {
          alvo.dispatchEvent(
            new MouseEvent("mouseenter", { ...opcoes, bubbles: false })
          );
          alvo.dispatchEvent(new MouseEvent("mouseover", opcoes));
          alvo.dispatchEvent(new MouseEvent("mousemove", opcoes));
        } catch {}
      }
    },

    encontrarIconeMais(linha) {
      const candidatos = linha.querySelectorAll(
        'svg[aria-label], [role="button"][aria-label], [aria-haspopup="menu"]'
      );

      for (const el of candidatos) {
        const rotulo = Utils.normalizar(el.getAttribute("aria-label"));

        if (
          rotulo.includes("see more options") ||
          rotulo.includes("more options") ||
          rotulo.includes("ver mais opcoes") ||
          rotulo.includes("mais opcoes") ||
          rotulo.includes("opcoes da mensagem") ||
          rotulo.includes("opciones") ||
          rotulo.includes("opzioni")
        ) {
          const botao = el.closest('[role="button"], button');
          if (botao && linha.contains(botao)) return botao;
        }
      }

      return linha.querySelector('[role="button"][aria-haspopup="menu"]');
    },

    ehElementoUI(elemento) {
      return !!elemento?.closest?.(
        "#painelControle, #overlayBloqueio, #copyrightGuihzzy, #botaoLimparMensagens"
      );
    },

    buscarRolavel(raiz, exigeSobra = true, faixaHorizontal = null) {
      if (!raiz || raiz.nodeType !== 1) return null;

      const composer = DOM.localizarComposer();
      let nativo = null;
      let reserva = null;

      const visitar = (el, profundidade) => {
        if (profundidade > 12 || nativo) return;
        if (DOM.ehElementoUI(el)) return;

        if (el.clientHeight >= 120) {
          const rect = el.getBoundingClientRect();
          const dentroFaixa =
            !faixaHorizontal ||
            (rect.right > faixaHorizontal.left &&
              rect.left < faixaHorizontal.right);

          if (dentroFaixa) {
            const rolavelCss = DOM.ehRolavel(el);
            const temSobra = DOM.temSobra(el);

            if (exigeSobra ? temSobra : rolavelCss) {
              const contemComposer =
                composer && (el === composer || el.contains(composer));
              if (rolavelCss && !contemComposer) {
                nativo = el;
                return;
              }
              if (!reserva) reserva = el;
            }
          }
        }

        for (const filho of el.children || []) {
          visitar(filho, profundidade + 1);
        }
      };

      visitar(raiz, 0);
      return nativo || reserva;
    },

    localizarPainelRolavel(referencia = null, exigeSobra = true) {
      const conversa = document.querySelector(SELETORES.conversa);
      if (conversa) {
        const achado = DOM.buscarRolavel(conversa, exigeSobra);
        if (achado) return achado;
      }

      const composer = DOM.localizarComposer();
      let faixaHorizontal = null;

      if (composer) {
        const rc = composer.getBoundingClientRect();
        if (rc.width > 40) {
          faixaHorizontal = {
            left: rc.left - 80,
            right: rc.right + 80,
          };

          const x = rc.left + rc.width / 2;
          const pontosY = [
            Math.max(80, rc.top * 0.5),
            Math.max(80, rc.top - 80),
          ];

          for (const y of pontosY) {
            let alvo = null;
            try {
              alvo = document.elementFromPoint(x, y);
            } catch {}

            if (!alvo || DOM.ehElementoUI(alvo)) continue;

            let atual = alvo;
            let reserva = null;
            for (
              let nivel = 0;
              atual && atual !== document.documentElement && nivel < 25;
              nivel++
            ) {
              if (atual.clientHeight >= 120) {
                const rolavelCss = DOM.ehRolavel(atual);
                if (exigeSobra ? DOM.temSobra(atual) : rolavelCss) {
                  if (rolavelCss) return atual;
                  if (!reserva) reserva = atual;
                }
              }
              atual = atual.parentElement;
            }
            if (reserva) return reserva;
          }
        }
      }

      if (
        referencia &&
        referencia !== document.body &&
        referencia !== document.documentElement
      ) {
        const achado = DOM.buscarRolavel(
          referencia,
          exigeSobra,
          faixaHorizontal
        );
        if (achado) return achado;
      }

      return null;
    },

    obterRolagemConversa(referencia = null) {
      if (DOM._roladorCache?.isConnected && DOM.temSobra(DOM._roladorCache)) {
        return DOM._roladorCache;
      }

      const painelComSobra = DOM.localizarPainelRolavel(referencia, true);
      if (painelComSobra) {
        DOM._roladorCache = painelComSobra;
        return painelComSobra;
      }

      const candidatos = [
        DOM.localizarRolagemPeloComposer(),
        DOM.obterRaizConversa(),
        document.scrollingElement,
      ];

      for (const candidato of candidatos) {
        if (DOM.temSobra(candidato)) return candidato;
      }

      if (DOM._roladorCache?.isConnected) return DOM._roladorCache;

      return (
        DOM.localizarPainelRolavel(referencia, false) ||
        document.querySelector(SELETORES.conversa) ||
        document.scrollingElement
      );
    },

    obterRolagemDaLinha(linha) {
      return DOM.obterRolagemDasLinhas([linha]);
    },

    obterRolagemDasLinhas(linhas, referenciaFallback = null) {
      const referencia = linhas?.[0];
      if (!referencia) return DOM.obterRolagemConversa(referenciaFallback);

      const cache = DOM._roladorCache;
      if (
        cache?.isConnected &&
        (cache === document.scrollingElement || cache.contains(referencia)) &&
        DOM.temSobra(cache)
      ) {
        return cache;
      }

      // Sobe a árvore aceitando QUALQUER elemento com sobra real —
      // inclusive overflow:hidden/clip, que rola programaticamente igual.
      // Preferência: o mais próximo com overflow nativo.
      let atual = referencia.parentElement;
      let nativo = null;
      let qualquer = null;

      for (
        let nivel = 0;
        atual && atual !== document.documentElement && nivel < 60;
        nivel++
      ) {
        if (DOM.temSobra(atual)) {
          if (DOM.ehRolavel(atual)) {
            nativo = atual;
            break;
          }
          if (!qualquer) qualquer = atual;
        }

        atual = atual.parentElement;
      }

      const escolhido = nativo || qualquer;
      if (escolhido) {
        DOM._roladorCache = escolhido;
        return escolhido;
      }

      return DOM.obterRolagemConversa(referenciaFallback);
    },

    caixaDasLinhas(linhas) {
      let topo = Infinity;
      let fundo = -Infinity;
      let esquerda = Infinity;
      let direita = -Infinity;

      for (const linha of linhas || []) {
        const retangulo = linha.getBoundingClientRect();
        if (!retangulo.width || !retangulo.height) continue;
        topo = Math.min(topo, retangulo.top);
        fundo = Math.max(fundo, retangulo.bottom);
        esquerda = Math.min(esquerda, retangulo.left);
        direita = Math.max(direita, retangulo.right);
      }

      if (!Number.isFinite(topo) || fundo <= topo) return null;
      return { topo, fundo, esquerda, direita };
    },

    caixaConversa(rolagem) {
      for (const el of [
        rolagem,
        document.querySelector(SELETORES.conversa),
      ]) {
        if (
          el &&
          el !== document.scrollingElement &&
          el !== document.body &&
          el !== document.documentElement
        ) {
          const r = el.getBoundingClientRect();
          if (r.width > 40 && r.height > 40) {
            return {
              topo: r.top,
              fundo: r.bottom,
              esquerda: r.left,
              direita: r.right,
            };
          }
        }
      }

      const composer = DOM.localizarComposer();
      if (composer) {
        const rc = composer.getBoundingClientRect();
        if (rc.width > 40 && rc.top > 80) {
          return {
            topo: 60,
            fundo: Math.max(120, rc.top - 10),
            esquerda: rc.left,
            direita: rc.right,
          };
        }
      }

      return {
        topo: 0,
        fundo: window.innerHeight,
        esquerda: 0,
        direita: window.innerWidth,
      };
    },

    // Ponto de mira do wheel: dentro do painel de mensagens e sobre uma linha
    // real (ou no centro da conversa quando não há linhas). elementFromPoint
    // só é usado se devolver algo que não seja a nossa própria UI — o overlay
    // antigo capturava todos os wheels.
    alvoDeRolagem(linhas, rolagem) {
      const caixa = DOM.caixaDasLinhas(linhas) || DOM.caixaConversa(rolagem);

      const x = (caixa.esquerda + caixa.direita) / 2;
      const y = (caixa.topo + caixa.fundo) / 2;

      let alvo = null;
      try {
        alvo = document.elementFromPoint(x, y);
      } catch {}

      if (!alvo || DOM.ehElementoUI(alvo)) {
        alvo =
          linhas?.[Math.floor(linhas.length / 2)] ||
          linhas?.[0] ||
          rolagem ||
          document.querySelector(SELETORES.conversa) ||
          document.body;
      }

      return alvo;
    },

    etiquetaRolador(elemento) {
      if (!elemento) return "nenhum";
      if (elemento === document.scrollingElement) return "página";
      const classe = (elemento.className || "").toString().split(" ")[0];
      return `${elemento.tagName.toLowerCase()}.${classe || "?"}`;
    },

    limitesVisiveis(rolagem) {
      let topo = 0;
      let fundo = window.innerHeight;

      if (
        rolagem &&
        rolagem !== document.scrollingElement &&
        rolagem !== document.documentElement &&
        rolagem !== document.body
      ) {
        const r = rolagem.getBoundingClientRect();
        if (r.height > 0) {
          topo = Math.max(0, r.top);
          fundo = Math.min(window.innerHeight, r.bottom);
        }
      } else {
        const composer = DOM.localizarComposer();
        if (composer) {
          const rc = composer.getBoundingClientRect();
          if (rc.top > 120) fundo = Math.min(fundo, rc.top);
        }
      }

      return { topo, fundo };
    },

    rolarLinhaParaVisao(rolagem, linha, bloco = "top", margem = 12) {
      const limites = DOM.limitesVisiveis(rolagem);
      const retanguloLinha = linha.getBoundingClientRect();

      let delta;
      if (bloco === "top") {
        delta = retanguloLinha.top - limites.topo - margem;
      } else {
        delta = retanguloLinha.bottom - limites.fundo + margem;
      }

      const antes = rolagem.scrollTop;
      rolagem.scrollTop += delta;
      return rolagem.scrollTop !== antes;
    },

    clicarElemento(elemento) {
      Utils.log("Tentando clicar em:", elemento);
      
      // Método 1: Click direto
      try {
        elemento.click();
        Utils.log("✓ Click direto executado");
        return true;
      } catch (e) {
        Utils.log("✗ Click direto falhou:", e.message);
      }

      // Método 2: MouseEvent
      try {
        const eventos = ['mousedown', 'mouseup', 'click'];
        eventos.forEach(tipo => {
          elemento.dispatchEvent(new MouseEvent(tipo, {
            view: window,
            bubbles: true,
            cancelable: true,
            buttons: 1
          }));
        });
        Utils.log("✓ MouseEvents disparados");
        return true;
      } catch (e) {
        Utils.log("✗ MouseEvents falharam:", e.message);
      }

      // Método 3: PointerEvent
      try {
        const eventosPointer = ['pointerdown', 'pointerup'];
        eventosPointer.forEach(tipo => {
          elemento.dispatchEvent(new PointerEvent(tipo, {
            view: window,
            bubbles: true,
            cancelable: true,
            isPrimary: true
          }));
        });
        elemento.click();
        Utils.log("✓ PointerEvents + click executados");
        return true;
      } catch (e) {
        Utils.log("✗ PointerEvents falharam:", e.message);
      }

      return false;
    }
  };

  // ========== CONTROLE DE SCROLL ==========
  const ControleScroll = {
    congelar() {
      const body = document.body;
      const html = document.documentElement;
      const y = window.scrollY || html.scrollTop || body.scrollTop || 0;
      const x = window.scrollX || html.scrollLeft || body.scrollLeft || 0;

      estado.estadoRolagem = {
        x,
        y,
        estilos: {
          position: body.style.position,
          width: body.style.width,
          overflow: body.style.overflow,
          top: body.style.top,
          left: body.style.left,
          right: body.style.right,
        },
      };

      body.style.position = "fixed";
      body.style.width = "100%";
      body.style.overflow = "hidden";
      body.style.top = `-${y}px`;
      body.style.left = `-${x}px`;
      body.style.right = "0";
    },

    descongelar() {
      const body = document.body;
      if (!estado.estadoRolagem) return;

      const { x, y, estilos } = estado.estadoRolagem;
      body.style.position = estilos.position;
      body.style.width = estilos.width;
      body.style.overflow = estilos.overflow;
      body.style.top = estilos.top;
      body.style.left = estilos.left;
      body.style.right = estilos.right;

      estado.estadoRolagem = null;
      window.scrollTo(x, y);
    },
  };

  // ========== BLOQUEIO DE INTERAÇÃO ==========
  const BloqueioInteracao = {
    ativar() {
      const EVENTOS_BLOQUEADOS = [
        "click",
        "dblclick",
        "auxclick",
        "contextmenu",
        "mousedown",
        "mouseup",
        "pointerdown",
        "pointerup",
        "pointermove",
        "touchstart",
        "touchmove",
        "touchend",
        "wheel",
        "dragstart",
        "selectstart",
        "keydown",
        "keyup",
      ];

      const manipulador = (e) => {
        if (!e.isTrusted) return;

        const alvo = e.target;
        const dentroPainel =
          alvo && typeof alvo.closest === "function"
            ? alvo.closest("#painelControle")
            : null;

        if (dentroPainel) return;

        if (
          e.type === "mouseover" ||
          e.type === "mouseenter" ||
          e.type === "mousemove"
        ) {
          return;
        }

        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        return false;
      };

      const registros = [];
      for (const evt of EVENTOS_BLOQUEADOS) {
        const opts = { capture: true, passive: false };
        window.addEventListener(evt, manipulador, opts);
        document.addEventListener(evt, manipulador, opts);
        registros.push({ evt, manipulador, opts });
      }

      return () => {
        for (const { evt, manipulador, opts } of registros) {
          window.removeEventListener(evt, manipulador, opts);
          document.removeEventListener(evt, manipulador, opts);
        }
      };
    },
  };

  // ========== INTERFACE VISUAL ==========
  const Interface = {
    atualizarStatus(mensagem = null) {
      const el = document.getElementById("statusTexto");
      if (!el) return;

      if (mensagem) {
        el.textContent = mensagem;
      } else {
        el.textContent = `${estado.totalRemovidas} mensagens removidas`;
      }
    },

    criarOverlay() {
      const overlay = document.createElement("div");
      overlay.id = "overlayBloqueio";
      overlay.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        background: rgba(0, 0, 0, 0.75);
        backdrop-filter: blur(3px);
        z-index: 2147483646;
        pointer-events: none;
        cursor: not-allowed;
      `;

      const pararEvento = (e) => {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      };

      [
        "pointerdown",
        "pointerup",
        "pointermove",
        "mousedown",
        "mouseup",
        "click",
        "contextmenu",
        "touchstart",
        "touchmove",
        "touchend",
        "wheel",
        "dragstart",
      ].forEach((evt) => overlay.addEventListener(evt, pararEvento, true));

      document.body.appendChild(overlay);

      const copyright = document.createElement("div");
      copyright.id = "copyrightGuihzzy";
      copyright.style.cssText = `
        position: fixed;
        bottom: 20px;
        left: 20px;
        z-index: 2147483647;
        color: #a3a3a3;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
        font-size: 12px;
        font-weight: 400;
        text-shadow: 0 2px 8px rgba(0, 0, 0, 0.5);
        pointer-events: none;
        user-select: none;
      `;
      copyright.innerHTML = `© 2026 guihzzy. Todos os direitos reservados.`;
      document.body.appendChild(copyright);
    },

    criarPainelControle() {
      const painel = document.createElement("div");
      painel.id = "painelControle";
      painel.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        z-index: 2147483647;
        background: #1a1a1a;
        padding: 20px;
        border-radius: 8px;
        border: 1px solid #2a2a2a;
        box-shadow: 0 4px 24px rgba(0, 0, 0, 0.5);
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
        min-width: 260px;
        animation: slideIn 0.2s ease-out;
      `;

      painel.innerHTML = `
        <style>
          @keyframes slideIn {
            from {
              transform: translateX(320px);
              opacity: 0;
            }
            to {
              transform: translateX(0);
              opacity: 1;
            }
          }
          @keyframes dots {
            0%, 20% { content: '.'; }
            40% { content: '..'; }
            60%, 100% { content: '...'; }
          }
          .loading-dots::after {
            content: '...';
            animation: dots 1.5s infinite;
          }
        </style>
        <div style="display: flex; flex-direction: column; gap: 16px;">
          <div style="display: flex; align-items: center; gap: 8px; padding-bottom: 12px; border-bottom: 1px solid #2a2a2a;">
            <div style="
              width: 6px;
              height: 6px;
              background: #10b981;
              border-radius: 50%;
            "></div>
            <span style="
              color: #e5e5e5;
              font-size: 12px;
              font-weight: 500;
              text-transform: uppercase;
              letter-spacing: 0.5px;
            ">Em Progresso</span>
          </div>
          <div id="statusTexto" style="
            color: #a3a3a3;
            font-size: 14px;
            font-weight: 400;
          " class="loading-dots">Iniciando</div>
          <button id="botaoCancelar" style="
            background: #262626;
            color: #e5e5e5;
            border: 1px solid #3a3a3a;
            border-radius: 6px;
            padding: 10px 16px;
            font-weight: 500;
            font-size: 13px;
            cursor: pointer;
            transition: all 0.15s;
          ">
            Cancelar
          </button>
        </div>
      `;

      document.body.appendChild(painel);

      const botaoCancelar = document.getElementById("botaoCancelar");
      botaoCancelar.onclick = Processo.parar;
      botaoCancelar.onmouseover = () => {
        botaoCancelar.style.background = "#ef4444";
        botaoCancelar.style.borderColor = "#ef4444";
      };
      botaoCancelar.onmouseout = () => {
        botaoCancelar.style.background = "#262626";
        botaoCancelar.style.borderColor = "#3a3a3a";
      };
    },

    injetarBotaoInicial(noPai, pontoInsercao) {
      if (document.getElementById("botaoLimparMensagens")) return;
      if (!noPai) return;

      const botao = document.createElement("button");
      botao.id = "botaoLimparMensagens";
      botao.type = "button";
      botao.textContent = "Limpar";
      botao.style.cssText = `
        background: #1a1a1a;
        color: #e5e5e5;
        border: 1px solid #2a2a2a;
        border-radius: 6px;
        padding: 7px 14px;
        font-weight: 500;
        font-size: 13px;
        line-height: 16px;
        cursor: pointer;
        margin: 0 12px 0 4px;
        align-self: center;
        flex: 0 0 auto;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: all 0.15s ease;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      `;

      botao.onmouseover = () => {
        botao.style.background = "#262626";
        botao.style.borderColor = "#3a3a3a";
      };

      botao.onmouseout = () => {
        botao.style.background = "#1a1a1a";
        botao.style.borderColor = "#2a2a2a";
      };

      botao.onclick = Processo.iniciar;

      if (pontoInsercao && pontoInsercao.parentElement === noPai) {
        noPai.insertBefore(botao, pontoInsercao);
      } else {
        noPai.appendChild(botao);
      }
    },

    removerBotaoInicial() {
      document.getElementById("botaoLimparMensagens")?.remove();
    },

    removerInterface() {
      document.getElementById("overlayBloqueio")?.remove();
      document.getElementById("painelControle")?.remove();
      document.getElementById("copyrightGuihzzy")?.remove();
    },
  };

  // ========== PROCESSO PRINCIPAL ==========
  const Processo = {
    async iniciar() {
      if (estado.ativo) return;

      estado.ativo = true;
      estado.totalRemovidas = 0;
      estado.controladorAbortar = new AbortController();

      Utils.log("Iniciando processo de remoção...");

      const botao = document.getElementById("botaoLimparMensagens");
      if (botao) botao.style.display = "none";

      try {
        Interface.criarOverlay();
        Interface.criarPainelControle();

        estado.desbloqueadorInteracao = BloqueioInteracao.ativar();

        await Processo.executarLimpeza(estado.controladorAbortar.signal);
      } catch (erro) {
        console.error("[Limpeza DM] Erro durante o processo:", erro);
      } finally {
        if (estado.ativo || document.getElementById("overlayBloqueio")) {
          Processo.parar();
        }
      }
    },

    parar() {
      if (!estado.ativo && !document.getElementById("overlayBloqueio")) return;

      Utils.log("Parando processo...");
      estado.ativo = false;

      try {
        estado.controladorAbortar?.abort();
      } catch {}
      estado.controladorAbortar = null;

      try {
        estado.desbloqueadorInteracao?.();
      } catch {}
      estado.desbloqueadorInteracao = null;

      try {
        estado.funcoesLimpeza.forEach((fn) => fn());
      } catch {}
      estado.funcoesLimpeza = [];

      ControleScroll.descongelar();
      Interface.removerInterface();

      const botao = document.getElementById("botaoLimparMensagens");
      if (botao) botao.style.display = "inline-block";

      Utils.log(`Processo finalizado. Total: ${estado.totalRemovidas} mensagens`);
    },

    async executarLimpeza(sinal) {
      let divConversa = await DOM.aguardarRaizConversa(sinal);

      let primeiraLinha = null;
      for (let tentativa = 0; tentativa < 20 && !primeiraLinha; tentativa++) {
        primeiraLinha = DOM.obterLinhasMensagens(divConversa)[0];
        if (!primeiraLinha) await Utils.aguardar(150);
      }

      if (!primeiraLinha) {
        const linhasGlobais = DOM.obterLinhasMensagens(document);

        if (linhasGlobais.length) {
          Utils.log(
            "Linhas de mensagem encontradas fora da raiz; usando escopo global."
          );
          divConversa = document.body;
          primeiraLinha = linhasGlobais[0];
        }
      }

      if (!primeiraLinha) {
        const emConversa =
          divConversa !== document.body ||
          !!DOM.localizarComposer() ||
          !!document.querySelector(SELETORES.conversa) ||
          !!document.querySelector('main, [role="main"]');

        if (!emConversa) {
          const diagnostico = {
            composer: !!DOM.localizarComposer(),
            grupos: document.querySelectorAll('[role="group"]').length,
            rows: document.querySelectorAll('div[role="row"]').length,
            main: !!document.querySelector('main, [role="main"]'),
            url: window.location.pathname,
          };

          throw new Error(
            `Nenhuma mensagem encontrada na conversa — diagnostico: ${JSON.stringify(
              diagnostico
            )}`
          );
        }

        Utils.log(
          "Nenhuma mensagem visível inicialmente; rolando para cima para procurar novas mensagens."
        );
      }

      const linhasIniciais = DOM.obterLinhasMensagens(divConversa);

      // Nada de pular para o fim da conversa: o processo trabalha de cima
      // para baixo e sobe para carregar o histórico. Rolar para o fim aqui
      // era o "desce" que aparecia antes da primeira remoção.
      Utils.log(
        "Relatório inicial de rolagem:",
        DOM.relatorioRolagem(linhasIniciais)
      );

      let resolvedorNovasMensagens = null;
      const aguardarNovasMensagens = (tempoLimite = CONFIG.tempoEsperaNovas) =>
        new Promise((resolver, rejeitar) => {
          if (sinal?.aborted)
            return rejeitar(new Error("Abortado: aguardar novas mensagens"));

          if (resolvedorNovasMensagens) {
            const verificar = () => {
              if (!resolvedorNovasMensagens) resolver();
              else setTimeout(verificar, 50);
            };
            verificar();
            return;
          }

          let tempoEsgotado = false;
          const timeout = setTimeout(() => {
            tempoEsgotado = true;
            resolvedorNovasMensagens = null;
            rejeitar(new Error("Tempo esgotado aguardando novas mensagens"));
          }, tempoLimite);

          const aoAbortar = () => {
            clearTimeout(timeout);
            resolvedorNovasMensagens = null;
            rejeitar(new Error("Abortado: aguardar novas mensagens"));
          };
          sinal?.addEventListener("abort", aoAbortar, { once: true });

          resolvedorNovasMensagens = () => {
            if (tempoEsgotado) return;
            clearTimeout(timeout);
            sinal?.removeEventListener("abort", aoAbortar);
            resolvedorNovasMensagens = null;
            resolver();
          };
        });

      const ehNoDeMensagem = (no) =>
        no instanceof Element &&
        (no.matches?.(SELETORES.linhaMsg) ||
          !!no.querySelector?.(SELETORES.linhaMsg));

      const observadorConversa = new MutationObserver((mutacoes) => {
        if (!resolvedorNovasMensagens) return;

        for (const m of mutacoes) {
          for (const no of m.addedNodes || []) {
            if (ehNoDeMensagem(no)) {
              resolvedorNovasMensagens();
              return;
            }
          }
        }
      });

      observadorConversa.observe(document.body, {
        childList: true,
        subtree: true,
      });

      estado.funcoesLimpeza.push(() => {
        try {
          observadorConversa.disconnect();
        } catch {}
      });

      const removerMensagem = async (linha) => {
        if (sinal?.aborted) throw new Error("Abortado: remover mensagem");

        Utils.log("=== Iniciando remoção de mensagem ===");

        const rolagem = DOM.obterRolagemDaLinha(linha);

        // Só mexe na rolagem se a mensagem estiver fora da vista, e sempre
        // pelo lado mais curto. Mensagem já visível não desloca a tela.
        try {
          const retanguloLinha = linha.getBoundingClientRect();
          const limites = DOM.limitesVisiveis(rolagem);

          if (retanguloLinha.bottom < limites.topo) {
            DOM.rolarLinhaParaVisao(rolagem, linha, "top", 16);
          } else if (retanguloLinha.top > limites.fundo) {
            DOM.rolarLinhaParaVisao(rolagem, linha, "bottom", 16);
          }
        } catch {}
        await Utils.pausaAcao();

        DOM.dispararHover(linha);
        await Utils.aguardar(500);

        const botaoMais = DOM.encontrarIconeMais(linha);

        if (!botaoMais) {
          throw new Error("Ícone de mais opções não encontrado após hover");
        }

        Utils.log("Ícone de mais opções encontrado");

        await Utils.pausaAcao();

        // Clicar no botão "mais opções"
        Utils.log("Clicando no botão de mais opções...");
        DOM.clicarElemento(botaoMais);
        await Utils.aguardar(400);        
        Utils.log("Procurando item menu Unsend/Anular envio...");
        const itemDesfazer = await Utils.comTempoLimite(
          Observadores.aguardarCorrespondencia({
            raiz: document.body,
            sinal,
            rotulo: "item do menu Cancelar/Anular envio",
            corresponde: (n) => {
              if (!n.textContent) return false;
              if (
                n.tagName !== "SPAN" &&
                n.tagName !== "DIV" &&
                n.tagName !== "BUTTON"
              )
                return false;

              const bruto = (n.textContent || "").trim();
              if (!bruto || bruto.length > 40) return false;

              const texto = Utils.normalizar(bruto);
              if (!TEXTOS_DESFAZER.includes(texto)) return false;

              const clicavel = n.closest(
                '[role="menuitem"], [role="button"], button, [role="dialog"], [role="menu"]'
              );
              if (!clicavel) return false;

              Utils.log("Item menu encontrado:", { tag: n.tagName, texto });
              return true;
            },
          }),
          CONFIG.tempoLimiteMs,
          sinal,
          "item do menu Cancelar/Anular envio"
        );

        Utils.log("Item menu Unsend encontrado, clicando...");
        const botaoDesfazer =
          itemDesfazer.closest('[role="menuitem"]') ||
          itemDesfazer.closest('[role="button"]') ||
          itemDesfazer.closest("button") ||
          itemDesfazer.parentElement;
        
        DOM.clicarElemento(botaoDesfazer);
        await Utils.aguardar(400);     
        Utils.log("Procurando botão confirmar Unsend/Anular envio...");
        const botaoConfirmar = await Utils.comTempoLimite(
          Observadores.aguardarCorrespondencia({
            raiz: document.body,
            sinal,
            rotulo: "botão confirmar Cancelar/Anular envio",
            corresponde: (n) => {
              const clicavel =
                (n.tagName === "BUTTON" ||
                  n.getAttribute("role") === "button") &&
                !!n.closest('[role="dialog"]');
              if (!clicavel) return false;

              const texto = Utils.normalizar(n.textContent);
              if (
                !TEXTOS_DESFAZER.includes(texto) &&
                texto !== "confirmar" &&
                texto !== "confirm"
              )
                return false;

              Utils.log("Botão confirmar encontrado:", { texto });
              return true;
            },
          }),
          CONFIG.tempoLimiteMs,
          sinal,
          "botão confirmar Cancelar/Anular envio"
        );

        Utils.log("Clicando no botão confirmar...");
        DOM.clicarElemento(botaoConfirmar);
        await Utils.aguardar(400);

        Utils.log("Aguardando remoção da mensagem do DOM...");
        try {
          await Utils.comTempoLimite(
            Observadores.aguardarRemocao(linha, {
              raiz: divConversa,
              sinal,
              rotulo: "remoção da linha de mensagem",
            }),
            CONFIG.tempoLimiteMs,
            sinal,
            "remoção da mensagem"
          );
        } catch (erro) {
          if (sinal?.aborted) throw erro;

          const restouNoDom = linha.isConnected;
          const marcadaComoDesfeita =
            /unsent a message|desfiz o envio|desfez o envio|desfizeste o envio|anulaste o envio|anulou o envio/i.test(
              linha.innerText || ""
            );

          if (restouNoDom && !marcadaComoDesfeita) throw erro;

          Utils.log(
            "Linha não foi removida do DOM, mas foi marcada como desfeita — seguindo."
          );
        }
        
        Utils.log("✓ Mensagem removida com sucesso!");
        await Utils.pausaAcao();
      };

      const mensagensTravadas = new Set();

      const garantirRaizConversa = () => {
        if (
          divConversa?.isConnected &&
          DOM.obterLinhasMensagens(divConversa).length
        ) {
          return;
        }

        const candidatos = [
          document.querySelector(SELETORES.conversa),
          DOM.localizarRolagemPeloComposer(),
          DOM.localizarRolagemPorMensagens(),
          document.querySelector('main, [role="main"]'),
        ];

        const nova =
          candidatos.find(
            (c) =>
              c?.isConnected &&
              c !== divConversa &&
              c !== document.body &&
              (DOM.obterLinhasMensagens(c).length ||
                DOM.obterLinhasBrutas(c).length)
          ) ||
          (!divConversa?.isConnected
            ? candidatos.find((c) => c?.isConnected && c !== document.body)
            : null);

        if (!nova) return;

        Utils.log("Raiz remontada; re-resolvendo container da conversa.");
        divConversa = nova;
        DOM._rolagemCache = null;
        DOM._roladorCache = null;
      };

      const obterMensagensProprias = (raizConversa) =>
        DOM.obterLinhasMensagens(raizConversa).filter(
          (linha) =>
            !mensagensTravadas.has(linha) && DOM.ehMensagemPropria(linha)
        );

      const drenarMensagensCarregadas = async (incluirForaDaVisao = false) => {
        let contador = 0;

        while (!sinal?.aborted) {
          garantirRaizConversa();

          const linhas = obterMensagensProprias(divConversa);
          if (!linhas.length) break;

          const rolagem = DOM.obterRolagemDasLinhas(linhas, divConversa);
          const limites = DOM.limitesVisiveis(rolagem);

          const totalmenteVisiveis = [];
          const parcialmenteVisiveis = [];

          for (const item of linhas) {
            const r = item.getBoundingClientRect();
            if (!r.height) continue;
            if (r.top >= limites.topo - 2 && r.bottom <= limites.fundo + 2) {
              totalmenteVisiveis.push(item);
            } else if (
              r.bottom > limites.topo + 4 &&
              r.top < limites.fundo - 4
            ) {
              parcialmenteVisiveis.push(item);
            }
          }

          const candidatas = totalmenteVisiveis.length
            ? totalmenteVisiveis
            : parcialmenteVisiveis.length
            ? parcialmenteVisiveis
            : incluirForaDaVisao
            ? linhas
            : [];

          // Limpa primeiro todas as mensagens visíveis na tela (mais antiga
          // primeiro dentro da visão) antes de rolar para cima.
          const linha = DOM.maisAoTopo(candidatas);
          if (!linha) break;

          try {
            await removerMensagem(linha);
            contador++;
            estado.totalRemovidas++;
            Interface.atualizarStatus();
          } catch (erro) {
            if (sinal?.aborted) throw erro;

            mensagensTravadas.add(linha);
            Utils.log(
              "Mensagem não pôde ser removida, seguindo para a próxima:",
              erro?.message
            );
            Interface.atualizarStatus();

            if (mensagensTravadas.size > 500) break;
          }
        }

        return contador;
      };

      const assinaturaRolagem = (rolagem) => {
        const primeira = DOM.obterLinhaMaisAntiga(divConversa);

        return [
          Math.round(window.scrollY || 0),
          Math.round(document.scrollingElement?.scrollTop || 0),
          rolagem ? Math.round(rolagem.scrollTop) : 0,
          rolagem ? rolagem.scrollHeight : 0,
          primeira ? Math.round(primeira.getBoundingClientRect().top) : 0,
          DOM.obterLinhasBrutas(divConversa).length,
        ].join("|");
      };

      const dispararEventosScroll = (origem) => {
        try {
          for (
            let no = origem, nivel = 0;
            no && nivel < 20;
            nivel++, no = no.parentElement
          ) {
            no.dispatchEvent(new Event("scroll"));
          }
          document.scrollingElement?.dispatchEvent(new Event("scroll"));
        } catch {}
      };

      const dispararRajadaWheel = async (
        linhas,
        rolagem,
        { repeticoes = 8, deltaY = -260, intervaloMs = 50 } = {}
      ) => {
        const alvo = DOM.alvoDeRolagem(linhas, rolagem);
        const caixa =
          DOM.caixaDasLinhas(linhas) || DOM.caixaConversa(rolagem);
        const x = (caixa.esquerda + caixa.direita) / 2;
        const y = (caixa.topo + caixa.fundo) / 2;

        for (let repeticao = 0; repeticao < repeticoes; repeticao++) {
          const opcoes = {
            deltaY,
            deltaX: 0,
            deltaMode: 0,
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY: y,
          };

          try {
            alvo.dispatchEvent(new WheelEvent("wheel", opcoes));
          } catch {}
          if (rolagem && alvo !== rolagem) {
            try {
              rolagem.dispatchEvent(new WheelEvent("wheel", opcoes));
            } catch {}
          }

          if (intervaloMs > 0) await Utils.aguardar(intervaloMs);
        }

        return alvo;
      };

      const passoRolarParaCima = async () => {
        garantirRaizConversa();

        const linhas = DOM.obterLinhasBrutas(divConversa);
        const rolagem = DOM.obterRolagemDasLinhas(linhas, divConversa);
        const acimaDaVisao = DOM.obterLinhaAcimaDaVisao(
          linhas,
          rolagem,
          divConversa
        );
        const ancora =
          acimaDaVisao || DOM.obterLinhaMaisAntiga(divConversa) || linhas[0];

        if (!ancora) {
          Interface.atualizarStatus("Procurando mensagens acima...");
          Utils.log(
            "Nenhuma mensagem exibida; rolando para cima para procurar novas mensagens."
          );
        }

        const antes = assinaturaRolagem(rolagem);
        let depois = antes;

        const passo = Math.max(
          240,
          Math.floor(
            (rolagem?.clientHeight || window.innerHeight || 800) * 0.85
          )
        );

        // 1) scrollTop direto no rolador que realmente tem sobra.
        //    Wheel sintético NUNCA rola nativamente — este é o único passo
        //    com movimento garantido quando existe overflow de verdade.
        if (rolagem && DOM.temSobra(rolagem)) {
          const sobra = rolagem.scrollHeight - rolagem.clientHeight;
          const reverso = DOM.ehReverso(rolagem);
          // Normal: scrollTop vai de 0 (topo) a +sobra.
          // column-reverse: vai de -sobra (topo/antigas) a 0 (fundo/novas).
          // Nos dois casos, subir = DIMINUIR o scrollTop. O clamp é que muda.
          const minimo = reverso ? -sobra : 0;
          const maximo = reverso ? 0 : sobra;
          const alvo = Math.max(
            minimo,
            Math.min(maximo, rolagem.scrollTop - passo)
          );

          if (alvo !== rolagem.scrollTop) {
            rolagem.scrollTop = alvo;
            try {
              rolagem.dispatchEvent(new Event("scroll", { bubbles: true }));
            } catch {}
            await Utils.aguardar(CONFIG.pausaRolagem);
            depois = assinaturaRolagem(rolagem);
          }
        }

        // 2) scrollIntoView numa linha que está ACIMA do recorte visível.
        //    Funciona até em contêiner overflow:hidden/clip, que rola por JS.
        if (depois === antes && acimaDaVisao) {
          try {
            acimaDaVisao.scrollIntoView({ block: "start", inline: "nearest" });
          } catch {}
          await Utils.aguardar(CONFIG.pausaRolagem);
          depois = assinaturaRolagem(rolagem);
        }

        const rearmarTopoRolagem = async (deslocamento = 16) => {
          if (!rolagem || !DOM.temSobra(rolagem)) return;

          const sobra = rolagem.scrollHeight - rolagem.clientHeight;
          const topo = DOM.ehReverso(rolagem) ? -sobra : 0;
          const recuo = Math.min(deslocamento, Math.floor(sobra / 2));

          if (Math.abs(rolagem.scrollTop - topo) <= 1 && recuo >= 2) {
            rolagem.scrollTop = topo + recuo;
            await Utils.aguardar(60);
            rolagem.scrollTop = topo;
            try {
              rolagem.dispatchEvent(new Event("scroll", { bubbles: true }));
            } catch {}
          }
        };

        // 3) Rajada de wheel mirando numa linha real ou no centro da conversa
        //    quando não há mensagens exibidas.
        if (depois === antes) {
          const alvo = await dispararRajadaWheel(linhas, rolagem, {
            repeticoes: 8,
            deltaY: -260,
            intervaloMs: 50,
          });

          // Cutucão de scroll: alguns virtualizadores só buscam histórico
          // quando recebem um evento de scroll no contêiner, mesmo sem mover.
          dispararEventosScroll(ancora || alvo || rolagem || divConversa);
          await rearmarTopoRolagem(16);

          await Utils.aguardar(CONFIG.pausaRolagem);
          depois = assinaturaRolagem(rolagem);
        }

        // 4) Página inteira, para o caso de a thread rolar no documento.
        if (depois === antes) {
          const passoPagina = Math.max(
            240,
            Math.floor(window.innerHeight * 0.8)
          );

          try {
            window.scrollBy(0, -passoPagina);
          } catch {}

          const elementoRolagem = document.scrollingElement;
          if (elementoRolagem) {
            elementoRolagem.scrollTop = Math.max(
              0,
              elementoRolagem.scrollTop - passoPagina
            );
          }

          await Utils.aguardar(CONFIG.pausaRolagem);
          depois = assinaturaRolagem(rolagem);
        }

        Interface.atualizarStatus(
          `Rolando: topo ${rolagem ? Math.round(rolagem.scrollTop) : "?"}` +
            ` / ${rolagem ? rolagem.scrollHeight : "?"}` +
            ` (janela ${rolagem ? rolagem.clientHeight : "?"})` +
            ` · ${linhas.length} linhas · ${DOM.etiquetaRolador(rolagem)}`
        );

        if (depois !== antes) return true;

        // 5) Nada se moveu: espera carregamento preguiçoso por até 5s e
        //    tenta um recuo maior no topo + rajada de wheel antes de parar.
        const quantidade = DOM.obterLinhasBrutas(divConversa).length;
        const alturaAntes = rolagem ? rolagem.scrollHeight : 0;
        const houveNovasMensagens = () => {
          garantirRaizConversa();
          return (
            DOM.obterLinhasBrutas(divConversa).length > quantidade ||
            !!(rolagem?.isConnected && rolagem.scrollHeight > alturaAntes)
          );
        };

        try {
          await aguardarNovasMensagens(CONFIG.tempoEsperaTopoMs);
        } catch {}

        let cresceu = houveNovasMensagens();

        if (!cresceu) {
          await rearmarTopoRolagem(160);
          const alvo = await dispararRajadaWheel(linhas, rolagem, {
            repeticoes: 4,
            deltaY: -600,
            intervaloMs: 0,
          });
          dispararEventosScroll(ancora || alvo || rolagem || divConversa);

          try {
            await aguardarNovasMensagens(2500);
          } catch {}

          cresceu = houveNovasMensagens();
        }

        Utils.log(
          cresceu
            ? "Novas mensagens carregadas acima."
            : "Topo real atingido — nada mais acima.",
          {
            scroller: DOM.etiquetaRolador(rolagem),
            sobra: rolagem
              ? rolagem.scrollHeight - rolagem.clientHeight
              : null,
            scrollTop: rolagem ? Math.round(rolagem.scrollTop) : null,
            scrollHeight: rolagem ? rolagem.scrollHeight : null,
            clientHeight: rolagem ? rolagem.clientHeight : null,
          }
        );

        if (!cresceu) {
          Interface.atualizarStatus(
            `Parou: sem rolagem · topo ${rolagem ? Math.round(rolagem.scrollTop) : "?"}` +
              ` / ${rolagem ? rolagem.scrollHeight : "?"}` +
              ` (janela ${rolagem ? rolagem.clientHeight : "?"})` +
              ` · ${linhas.length} linhas · ${DOM.etiquetaRolador(rolagem)}`
          );
          Utils.log(
            "Relatório de ancestrais da mensagem mais antiga:",
            DOM.relatorioRolagem(linhas)
          );
        }

        return cresceu;
      };

      const passoRolarParaBaixo = async () => {
        garantirRaizConversa();

        const linhas = DOM.obterLinhasBrutas(divConversa);
        const rolagem = DOM.obterRolagemDasLinhas(linhas, divConversa);
        if (!rolagem || !DOM.temSobra(rolagem)) return false;

        const sobra = rolagem.scrollHeight - rolagem.clientHeight;
        const reverso = DOM.ehReverso(rolagem);
        const minimo = reverso ? -sobra : 0;
        const maximo = reverso ? 0 : sobra;
        const passo = Math.max(
          240,
          Math.floor((rolagem.clientHeight || window.innerHeight || 800) * 0.85)
        );
        const alvo = Math.min(
          maximo,
          Math.max(minimo, rolagem.scrollTop + passo)
        );

        if (Math.abs(alvo - rolagem.scrollTop) <= 1) return false;

        const antes = rolagem.scrollTop;
        rolagem.scrollTop = alvo;
        try {
          rolagem.dispatchEvent(new Event("scroll", { bubbles: true }));
        } catch {}
        await Utils.aguardar(CONFIG.pausaRolagem);

        return Math.abs(rolagem.scrollTop - antes) > 1;
      };

      const verificarLimpezaFinal = async () => {
        const MAX_RODADAS = 2;

        for (
          let rodada = 1;
          rodada <= MAX_RODADAS && !sinal?.aborted;
          rodada++
        ) {
          Interface.atualizarStatus(
            "Verificação final: conferindo mensagens restantes..."
          );
          Utils.log(`Iniciando verificação final (rodada ${rodada})...`);

          await Utils.aguardar(600);
          garantirRaizConversa();

          const tentativasAnteriores = new Set(mensagensTravadas);
          mensagensTravadas.clear();

          let removidasNaRodada = 0;

          removidasNaRodada += await drenarMensagensCarregadas(true);

          for (let passo = 0; passo < 200 && !sinal?.aborted; passo++) {
            const moveuParaBaixo = await passoRolarParaBaixo();
            if (!moveuParaBaixo) break;

            Interface.atualizarStatus(
              "Verificação final: varrendo conversa..."
            );
            removidasNaRodada += await drenarMensagensCarregadas(false);
          }

          removidasNaRodada += await drenarMensagensCarregadas(true);

          if (removidasNaRodada > 0 && !sinal?.aborted) {
            Utils.log(
              `Verificação final removeu ${removidasNaRodada} mensagem(ns) restante(s); revalidando topo...`
            );
            for (let passo = 0; passo < 200 && !sinal?.aborted; passo++) {
              await drenarMensagensCarregadas(false);
              const subiu = await passoRolarParaCima();
              if (!subiu) break;
            }
            await drenarMensagensCarregadas(true);
            continue;
          }

          for (const item of tentativasAnteriores) {
            if (item?.isConnected && DOM.ehMensagemPropria(item)) {
              mensagensTravadas.add(item);
            }
          }
          break;
        }
      };

      Interface.atualizarStatus("Iniciando limpeza...");

      let passagensSemRemover = 0;

      while (!sinal?.aborted) {
        const removidas = await drenarMensagensCarregadas(false);

        if (removidas > 0) {
          passagensSemRemover = 0;
          Utils.log(
            `${removidas} mensagem(ns) removida(s) nesta passagem (total: ${estado.totalRemovidas})`
          );
        } else {
          passagensSemRemover++;
          if (passagensSemRemover > 200) {
            Utils.log(
              "Sem progresso após várias passagens de rolagem. Encerrando."
            );
            break;
          }
        }

        Interface.atualizarStatus("Rolando para cima...");
        const continuar = await passoRolarParaCima();
        if (!continuar) {
          const extras = await drenarMensagensCarregadas(true);
          if (extras > 0) {
            passagensSemRemover = 0;
            continue;
          }
          break;
        }
      }

      if (!sinal?.aborted) {
        await verificarLimpezaFinal();
      }

      Interface.atualizarStatus(
        mensagensTravadas.size
          ? `✅ Concluído! ${estado.totalRemovidas} mensagens removidas · ${mensagensTravadas.size} não puderam ser removidas`
          : `✅ Verificado! Tudo limpo (${estado.totalRemovidas} mensagens removidas)`
      );
      await Utils.aguardar(1500);

      if (sinal?.aborted) throw new Error("Abortado: execução");
    },
  };

  // ========== MONITORAMENTO DE URL ==========
  const Navegacao = {
    rotulosInfo: new Set([
      "conversation information",
      "conversation info",
      "conversation details",
      "informacoes da conversa",
      "informacao da conversa",
      "detalhes da conversa",
      "info da conversa",
    ]),

    rotulosAncora: new Set([
      "conversation information",
      "conversation info",
      "conversation details",
      "informacoes da conversa",
      "informacao da conversa",
      "detalhes da conversa",
      "info da conversa",
      "audio call",
      "chamada de audio",
      "video call",
      "chamada de video",
    ]),

    _agendador: null,

    normalizar(texto) {
      return (texto || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
    },

    localizarAncora() {
      // O cabeçalho da conversa é o único ponto do Direct que expõe estes
      // controles. A âncora não depende mais de um <a> de perfil nem de uma
      // quantidade fixa de parentElements entre o ícone e a barra.
      const candidatos = document.querySelectorAll(
        'svg[aria-label], div[role="button"][aria-label], button[aria-label]'
      );

      let ancoraReserva = null;

      for (const el of candidatos) {
        const rotulo = Navegacao.normalizar(el.getAttribute("aria-label"));
        if (!Navegacao.rotulosAncora.has(rotulo)) continue;

        const botao = el.closest('div[role="button"], button') || el;
        if (!botao.getClientRects().length) continue;

        if (Navegacao.rotulosInfo.has(rotulo)) return botao;
        if (!ancoraReserva) ancoraReserva = botao;
      }

      return ancoraReserva;
    },

    paginaDeThread() {
      return (
        window.location.pathname.startsWith("/direct/t/") ||
        !!document.querySelector('[contenteditable="true"][role="textbox"]')
      );
    },

    agendar() {
      if (Navegacao._agendador) return;

      Navegacao._agendador = setTimeout(() => {
        Navegacao._agendador = null;
        Navegacao.verificarMudancaUrl();
      }, 200);
    },

    verificarMudancaUrl() {
      const urlAtual = window.location.href;

      if (urlAtual !== estado.urlAnterior) {
        estado.urlAnterior = urlAtual;

        if (estado.ativo) {
          console.warn(
            "[Limpeza DM] URL alterada durante o processo. Parando..."
          );
          Processo.parar();
        }
      }

      if (!window.location.pathname.startsWith("/direct")) {
        Interface.removerBotaoInicial();
        return;
      }

      if (!Navegacao.paginaDeThread()) {
        Interface.removerBotaoInicial();
        return;
      }

      if (document.getElementById("botaoLimparMensagens")) return;

      const ancora = Navegacao.localizarAncora();
      if (!ancora?.parentElement) return;

      let hospedeiro = ancora.parentElement;
      for (let nivel = 0; nivel < 4 && hospedeiro !== document.body; nivel++) {
        if (hospedeiro.children.length >= 2) break;
        if (!hospedeiro.parentElement) break;
        hospedeiro = hospedeiro.parentElement;
      }

      let alvo = ancora;
      while (alvo.parentElement && alvo.parentElement !== hospedeiro) {
        alvo = alvo.parentElement;
      }

      Interface.injetarBotaoInicial(hospedeiro, alvo);
    },
  };

  // ========== INICIALIZAÇÃO ==========
  console.log("✨ Instagram - Limpar Mensagens DM carregado com sucesso!");

  const observadorNavegacao = new MutationObserver(Navegacao.agendar);
  observadorNavegacao.observe(document.body, {
    childList: true,
    subtree: true,
  });

  // Rede de segurança: o header da conversa pode ser montado em uma mutação
  // não capturada ou reaproveitado pelo React depois de uma navegação SPA.
  setInterval(Navegacao.verificarMudancaUrl, 2000);

  Navegacao.verificarMudancaUrl();
})();
