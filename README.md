# HQ Tech Control Center

> **Suíte completa de otimização, manutenção, gerenciamento de aplicativos e atualização oficial de drivers para Windows 11.**

Desenvolvido por **Henrique Eduardo (HQ Tech)** — Versão atual: **v3.0.0**

---

## Visão Geral

O **HQ Tech Control Center** é um aplicativo desktop desenvolvido com **Electron**, **React**, **TypeScript** e **Vite**, projetado para centralizar a manutenção, performance, monitoramento ao vivo e atualização oficial de PCs com Windows 11 em uma interface moderna, rápida e responsiva — com suporte a **ações silenciosas em segundo plano** direto pela bandeja do sistema (System Tray).

---

## Principais Recursos

### 1. Dashboard & Sensores em Tempo Real

- Monitoramento ao vivo de **CPU**, **GPU**, **Memória RAM** e **Armazenamento (Disco C:)** com leitura instantânea via `statfs`.
- Layout assimétrico com cartões de ação rápida (*Manutenção Semanal*, *Otimização Profunda* e *Atualizador de Apps*) e painel **Windows Update** integrado (com cache em memória e histórico recente).

### 2. Otimizações do Sistema (com Comparativo Pós-Reinicialização)

- **Manutenção Semanal (8 rotinas fixas):** limpeza de arquivos temporários, cache do Windows Update, otimização de memória RAM (Working Set), flush de DNS, TRIM de SSD/NVMe, reset de cache da Microsoft Store, logs de eventos e cache temporário de navegadores.
- **Otimização Profunda / Longo Prazo:** ponto de restauração prévio, ajustes de kernel/RAM, desativação segura de serviços pesados e telemetria (mantendo serviços Xbox & Gaming ativos) e aplicação de 24 políticas de privacidade e desempenho (GPEdit).
- **Comparativo Antes vs Depois:** antes de iniciar qualquer otimização pelo painel, o sistema salva um snapshot (`RAM livre`, `% de uso`, `Disco livre`, `Processos ativos`, `Serviços em execução`). Após a reinicialização do PC, ao abrir o app novamente, um modal exibe o ganho obtido.

### 3. Atualizador Universal de Aplicativos

- Varredura de atualizações via **Winget** (parser aprimorado sem loop de pacotes `Unknown` e suporte a colunas deslocadas) com **ícones em alta resolução** extraídos automaticamente do sistema.
- Integração com a **Microsoft Store** no modo interativo e atualização silenciosa via Winget em segundo plano no modo Tray / Jump List.

### 4. Instalador de Programas (183 Aplicativos)

- Catálogo completo organizado por categorias com filtro suspenso no canto direito:
  - **Navegadores & Comunicação** (Chrome, Brave, Opera, Opera GX, Firefox, Edge, Vivaldi, Discord, Telegram, Zoom, Teams, WhatsApp, Slack, Thunderbird, etc.)
  - **Desenvolvimento** (Git, GitHub Desktop, VS Code, Antigravity IDE, Cursor, Node.js, Python 3, Docker Desktop, MySQL, MinGW, Java, Notepad++, Sublime Text 4, PuTTY, WinSCP, Arduino IDE 2, etc.)
  - **Runtimes (.NET / Java / VC++)** (.NET Framework 4.8.1, .NET Desktop & ASP.NET Core 8/9/10, WebView2, Temurin, Amazon Corretto, Visual C++ Redistributables 2005–2022+)
  - **Monitoramento de Hardware** (CPU-Z, GPU-Z, HWMonitor, CrystalDiskInfo, ASUS GPU Tweak III)
  - **Produtividade & Office** (Microsoft 365 / Office, LibreOffice, OpenOffice, Foxit Reader, SumatraPDF, PDF24 Creator, Calibre, 7-Zip, WinRAR, PeaZip, VLC, Spotify, Dropbox, Google Drive, OneDrive, etc.)
  - **Utilitários & Downloads** (AnyDesk, TeamViewer 15, RustDesk, Wireshark, PowerToys, Tailscale, WireGuard, ZeroTier, WizTree, WinDirStat, Everything, TeraCopy, VirtualBox, qBittorrent, FDM, 3uTools, etc.)
  - **Segurança & Senhas** (Malwarebytes, Bitwarden, 1Password, KeePass, KeePassXC, etc.)
  - **Mídia & Codecs / Design & Edição / Impressão 3D / Jogos / IA & Outros**
- Todos os itens começam desmarcados para seleção livre do usuário e baixam sempre a versão mais recente via **Winget** (ou redirecionam para o site oficial quando não há pacote Winget).

### 5. Desinstalador Completo de Aplicativos

- Listagem unificada de aplicativos **Win32** e **Microsoft Store** com ícones em alta resolução, tamanho estimado, filtro de busca e seleção múltipla.
- Desinstalação assistida com opção de **limpeza profunda de resquícios** (pastas residuais, entradas de registro e rastros).

### 6. Atualizador Oficial de Drivers WHQL & Portais

- Varredura de drivers via **Windows Update Agent (WUA)** com classificação inteligente que filtra adaptadores virtuais, monitores genéricos e placeholders ACPI/System.
- Fluxo oficial e seguro: criação automática de **Ponto de Restauração**, **backup automático do driver atual**, instalação oficial **WHQL** e **rollback com 1 clique** direto pela interface.
- Detecção automática do hardware instalado (**NVIDIA**, **AMD**, **Intel** e fabricantes de placa-mãe/notebook como **GIGABYTE**, **ASUS**, **MSI**, **ASRock**, **Dell**, **Lenovo**, **HP**, **Acer**, **VAIO**, **Samsung**), identificando se a suíte oficial já está instalada ou abrindo o portal oficial.

### 7. Overlay Gamer HUD de Performance

- Overlay flutuante em tempo real para jogos e benchmarks com métricas de **FPS real (via PresentMon v2 ETW)**, estatísticas de sessão (**Mín / Méd / Máx**), **GPU**, **VRAM**, **CPU**, **RAM** e nome do processo em foco.
- Personalização de posição na tela (8 âncoras), opacidade, escala ajustável e atalhos globais (`Ctrl+Shift+O` para alternar e `Ctrl+Shift+R` para zerar estatísticas).

### 8. HUD Interativo na Bandeja (System Tray) & Ações Silenciosas

- Clique simples ou direito no ícone da bandeja abre um **HUD flutuante em tema escuro** com gauges circulares ao vivo de **CPU**, **GPU**, **RAM** e **Disco C:** (polling apenas enquanto o HUD está visível, com consumo zero quando fechado).
- Toggles rápidos para **Overlay Gamer** (`Ctrl+Shift+O`) e **Iniciar com o Windows**.
- **Ações silenciosas em 2º plano** (*Limpar RAM & Cache*, *Otimização Semanal*, *Atualizar Apps* e *Checar Updates*): executam sem abrir a janela principal e sem forçar reinicialização ou Microsoft Store, enviando **notificação do Windows** com o resumo real do que aconteceu (RAM/Disco liberados, etapas aplicadas, apps atualizados ou pendências encontradas).
- **Jump List silenciosa na barra de tarefas** e manutenções agendadas (7 dias / 90 dias) também executadas silenciosamente em segundo plano.

### 9. Configurações do Sistema & Auto-Atualização

- Página dedicada no rodapé da barra lateral para gerenciar **Iniciar com o Windows** (Agendador de Tarefas `ONLOGON` elevado `/RL HIGHEST`), **Privilégios de Administrador**, **Atualizações Automáticas ao abrir**, **Notificações na Área de Trabalho** e acesso à **Pasta de Dados & Logs**.
- Verifica novas versões diretamente nas Releases oficiais deste repositório no GitHub, baixa o instalador automaticamente em segundo plano e exibe o pop-up para **Reiniciar e Atualizar**.

---

## Novidades da Versão v3.0.0

- **HUD Interativo da Bandeja & Ações Silenciosas:** novo popover flutuante na bandeja do sistema com telemetria ao vivo de CPU, GPU, RAM e Disco C:, toggles rápidos e execução silenciosa em 2º plano com notificações detalhadas. A Jump List da barra de tarefas e as manutenções agendadas agora também operam de forma silenciosa sem abrir o app.
- **Atualizador Oficial de Drivers WHQL com Backup e Rollback:** varredura inteligente via Windows Update Agent com filtragem de dispositivos irrelevantes, criação automática de Ponto de Restauração, backup automático dos drivers atuais, instalação oficial WHQL e reversão (rollback) com 1 clique.
- **Dashboard, Console & Experiência Visual Redesenhados:** nova grade assimétrica na Home com sensores de disco em tempo real (`statfs`), histórico recente do Windows Update, drawer de console redesenhado e ícones em alta resolução no Atualizador e no Desinstalador.
- **Correções no Overlay Gamer HUD:** corrigido o recorte da parte inferior do HUD em escalas acima de `1.0x` e aprimorada a resolução do `PresentMon.exe` em builds empacotados (`app.asar.unpacked`).
- **Remoção do módulo antigo de Stress Test:** código legado removido para manter o aplicativo leve, focado e estável.
- **Suíte de Testes Unitários:** adicionados testes automatizados cobrindo regras de drivers, parser do Winget, utilitários do Overlay e posicionamento/notificações do Tray HUD.

---

## Como Executar Localmente (Desenvolvimento)

### Pré-requisitos

- **Windows 11** (ou Windows 10 64-bit)
- **Node.js** (v18+ recomendado; v22+ para `npm test` com `--experimental-strip-types`)
- **Winget** (Gerenciador de Pacotes do Windows)

### Passos

```powershell
# 1. Instalar dependências
npm install

# 2. Iniciar em modo de desenvolvimento
npm run dev

# 3. Verificar tipagem e executar testes unitários
npm run typecheck
npm test

# 4. Gerar o instalador Windows (.exe) na pasta release/
npm run dist
```

---

## Direitos Autorais, Licença e Aviso Anti-Plágio

**© 2026 Henrique Eduardo (HQ Tech). Todos os direitos reservados.**

Este projeto, incluindo seu código-fonte, identidade visual (**HQ Tech**), logotipos, estrutura de automações, scripts de otimização, interface e instaladores compilados, é propriedade intelectual exclusiva do autor (**[@ohenriqueeduardo](https://github.com/ohenriqueeduardo)**).

- **É expressamente proibido:**
  - Copiar, clonar para redistribuição, modificar a marca (*rebranding*), remover créditos ou publicar este projeto/executável como se fosse de sua autoria.
  - Comercializar, revender ou distribuir versões modificadas ou originais sem autorização prévia e por escrito do autor.
  - Utilizar engenharia reversa ou extração dos binários publicados para apropriação indevida.
- **Uso permitido:**
  - Uso pessoal e técnico do instalador oficial obtido exclusivamente através das **Releases oficiais** deste repositório (`github.com/ohenriqueeduardo/optimizer`).
  - Estudo e análise do código apenas para fins educacionais pessoais, mantendo integralmente os créditos originais.

> Qualquer violação aos direitos autorais ou tentativa de plágio está sujeita às medidas cabíveis previstas na Lei de Direitos Autorais (Lei nº 9.610/1998) e na Lei de Software (Lei nº 9.609/1998), além de denúncia formal (DMCA) nas plataformas de hospedagem.
