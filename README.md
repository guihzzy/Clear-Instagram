<h1 align="center">Clear Instagram</h1>

<p align="center">
  <b>Userscript para remover automaticamente todas as mensagens enviadas por você em uma conversa do Instagram Direct.</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Userscript-Tampermonkey_%26_Violentmonkey-00485B?style=for-the-badge&logo=tampermonkey&logoColor=white" alt="Userscript" />
  <img src="https://img.shields.io/badge/Author-Guih-FF4500?style=for-the-badge" alt="Author" />
  <img src="https://img.shields.io/badge/Language-JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript" />
  <img src="https://img.shields.io/badge/License-MIT-10B981?style=for-the-badge" alt="MIT License" />
</p>

---

## 📦 Sobre o Script

O **Instagram - Limpar Mensagens DM** adiciona um botão **"Limpar"** diretamente no cabeçalho das conversas do Instagram Direct, permitindo cancelar o envio (*Unsend*) de todas as suas mensagens automaticamente — sem precisar clicar manualmente uma por uma.

> 🆕 **Novidades (v3.2):**
> - **Limpeza da tela antes de rolar:** agora todas as mensagens próprias visíveis na área atual são removidas primeiro antes de o script rolar para cima, evitando rolagem desnecessária a cada exclusão.
> - **Busca automática quando não há mensagens exibidas:** se a conversa abrir sem mensagens visíveis na tela (ou após limpar todas as mensagens carregadas), o script continua rolando para cima automaticamente para procurar e carregar mensagens anteriores em vez de encerrar.
> - **Verificação final completa:** ao concluir a subida, faz uma varredura do topo até o fundo da conversa (e tenta novamente falhas transitórias) para confirmar que nenhuma mensagem própria ficou para trás.

| Recurso | Descrição | Categoria | Status |
| :--- | :--- | :--- | :---: |
| **Limpeza em Lote na Tela** | Remove todas as mensagens próprias visíveis na tela atual (da mais antiga à mais recente visível) antes de avançar a rolagem para cima. | `Automation` `DM` | **Atualizado** |
| **Rolagem Inteligente sem Mensagens** | Continua rolando para cima (`scrollTop`, eventos `wheel` e `scroll`) mesmo quando não há mensagens exibidas no DOM no momento, buscando histórico acima. | `Navigation` `Virtualizer` | **Atualizado** |
| **Verificação Final de Ponta a Ponta** | Ao atingir o topo, revalida falhas transitórias e varre a conversa até o fundo antes de finalizar, garantindo que tudo foi limpo. | `Reliability` `Verification` | **Novo** |
| **Detecção de Painel & Layout Reverso** | Identifica o contêiner rolável real da conversa (inclusive layouts `column-reverse` e estruturas onde o composer é irmão da lista de mensagens). | `DOM` `Compatibility` | **Atualizado** |
| **Painel de Progresso & Cancelamento** | Exibe contador em tempo real, bloqueia interações acidentais na página com overlay e permite cancelar a execução a qualquer momento. | `UI` `Safety` | — |
| **Suporte Multilíngue** | Compatível com textos de menu e confirmação do Instagram em português, inglês e espanhol/italiano (`Desfazer envio`, `Cancelar envio`, `Anular envio`, `Unsend`, etc.). | `i18n` | — |
| **Detecção de Fim Real da Conversa** | Aguarda o carregamento preguiçoso no topo antes de concluir e informa quantas mensagens foram removidas (e eventuais mensagens que não puderam ser desfeitas). | `Reliability` | — |

---

## 🛠️ Como Instalar e Utilizar

### 1. Instalar um gerenciador de userscripts

Você precisa de uma extensão no navegador para executar userscripts:

- **[Tampermonkey](https://www.tampermonkey.net/)** (Chrome, Firefox, Edge, Safari, Opera)
- **[Violentmonkey](https://violentmonkey.github.io/)** (Chrome, Firefox, Edge)
- **[Greasemonkey](https://www.greasespot.net/)** (Firefox)

### 2. Instalar o script

Clique no link abaixo para instalar diretamente:

[**📥 Instalar Instagram - Limpar Mensagens DM (v3.2)**](https://raw.githubusercontent.com/guihzzy/Clear-Instagram/main/instagram-limpar-mensagens.user.js)

Ou copie manualmente o conteúdo de [`instagram-limpar-mensagens.user.js`](instagram-limpar-mensagens.user.js) e crie um novo script no seu gerenciador.

### 3. Como usar

1. **Acesso**: Abra o Instagram Web (`https://www.instagram.com`) e entre no **Direct**.
2. **Conversa**: Navegue até a conversa cujas mensagens enviadas você deseja apagar.
3. **Execução**: Clique no botão **"Limpar"** adicionado no cabeçalho da conversa (ao lado do ícone de informações/chamada).
4. **Acompanhamento**: Aguarde o painel no canto superior direito concluir a remoção.
5. **Interrupção**: Clique em **"Cancelar"** a qualquer momento para interromper o processo com segurança.

---

## ⚙️ Como Funciona

1. Injeta o botão **"Limpar"** automaticamente na barra superior da conversa ativa (com monitoramento de navegação SPA).
2. Ao iniciar:
   - Ativa o overlay de proteção e bloqueia cliques/teclas acidentais fora do painel de controle.
   - Localiza a raiz e o contêiner rolável da conversa (mesmo se não houver mensagens visíveis inicialmente).
   - **Drena primeiro a tela atual**: percorre e cancela o envio de todas as suas mensagens visíveis na tela antes de rolar.
   - **Rola para cima**: quando não restam mais mensagens próprias na tela (ou quando não há nenhuma mensagem exibida), rola para cima para expor e carregar mensagens mais antigas do histórico.
   - Repete o ciclo até atingir o topo real da conversa e não haver novas mensagens carregadas.

---

## 🔧 Configurações

Você pode ajustar os tempos e o modo de depuração no objeto `CONFIG` dentro de [`instagram-limpar-mensagens.user.js`](instagram-limpar-mensagens.user.js):

```javascript
const CONFIG = {
  tempoLimiteMs: 10000,      // Tempo máximo de espera por ação (10s)
  intervaloAcaoMs: 150,      // Intervalo entre ações (150ms)
  tempoEsperaNovas: 60000,   // Tempo para aguardar novas mensagens (60s)
  tempoEsperaTopoMs: 5000,   // Espera no topo para carregamento preguiçoso (5s)
  pausaRolagem: 250,         // Pausa após cada passo de rolagem (250ms)
  debugMode: false,          // Ativa logs detalhados no console ([DM Cleaner])
};
```

---

## 🔒 Boas Práticas, Avisos & Disclaimer

- ⚠️ **A remoção é irreversível:** mensagens desfeitas (*Unsend*) não podem ser recuperadas.
- ⚠️ **Limites da plataforma:** o Instagram pode aplicar limites temporários a ações automatizadas; use com moderação.
- ⚠️ **Não feche a aba:** evite atualizar ou fechar a página enquanto o painel estiver em execução.
- 🐛 **Problemas conhecidos:**
  - Alterações significativas no DOM do Instagram Web podem exigir atualização dos seletores.
  - Conversas muito longas podem levar bastante tempo para serem totalmente limpas.
  - Caso o histórico trave temporariamente no carregamento do servidor, recarregue a página e execute novamente.

> **Disclaimer:** Este script é fornecido "como está", sem garantias de qualquer tipo. Use por sua conta e risco. Projeto independente, sem afiliação com Instagram ou Meta Platforms, Inc.

---

## 📞 Suporte & Licença

- **Suporte / Bugs:** Verifique se está na versão mais recente e abra uma [issue](https://github.com/guihzzy/Clear-Instagram/issues).
- **Licença:** Distribuído sob a Licença MIT — veja [LICENSE](LICENSE) para mais detalhes.
- **Autor:** Desenvolvido e mantido por **[guihzzy](https://github.com/guihzzy)**.

---

<p align="center">Feito com ❤️ por <b>Guih</b></p>
