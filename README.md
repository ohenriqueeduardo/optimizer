# HQ Tech Control Center

> **Suíte completa de otimização, manutenção, gerenciamento de aplicativos e diagnóstico de drivers para Windows 11.**

Desenvolvido por **Henrique Eduardo (HQ Tech)** — Versão atual: **v2.8.0**

---

## Novidades da Versão v2.8.0

- **Nova Aba de Configurações:** centraliza em um único lugar no rodapé da barra lateral o controle de **Iniciar com o Windows**, **Privilégios de Administrador**, **Atualizações Automáticas**, **Notificações na Área de Trabalho** e **Pasta de Logs/Dados**, com switches animados estilo Apple.
- **Inicialização Automática com o Windows:** o aplicativo agora se registra automaticamente no **Agendador de Tarefas do Windows** (`ONLOGON` com privilégio elevado `/RL HIGHEST`), iniciando junto com o sistema em segundo plano na bandeja do sistema (System Tray) sem bloqueio de UAC, e limpando o registro na desinstalação.
- **Auto-Atualização com Download Automático ao Abrir:** ao iniciar o aplicativo, caso exista uma nova release no GitHub, o instalador `.exe` é baixado automaticamente em segundo plano e um pop-up é exibido para **Reiniciar e Atualizar** imediatamente.
- **Padrões Ativos:** atualização automática, notificações na área de trabalho e execução elevada no build instalado habilitados por padrão.

---

## Novidades da Versão v2.7.0

- **Correção & Cache do Windows Update:** as atualizações do Windows agora são buscadas apenas na inicialização (de forma escalonada para evitar engasgos na abertura) e quando o usuário clica manualmente em buscar atualizações — permanecendo fixas ao trocar de aba.
- **Botão manual no card de Windows Update (Drivers):** adicionado o botão **Buscar Atualizações** diretamente na aba **Windows Update & Drivers**.
- **Overlay HUD de Performance:** overlay flutuante para jogos com métricas em tempo real (FPS/PresentMon, GPU, VRAM, CPU e RAM), personalização de posição/escala e atalhos globais.
- **Desinstalador de Apps:** listagem de aplicativos instalados com opção de desinstalação e limpeza de resquícios.
- **Stress Test:** módulo de teste de estresse para Memória RAM e velocidade de Disco.

---

## Novidades da Versão v2.6.2

- **Instalador com Termo de Aceite:** inclusão da etapa obrigatória de aceite explicando o processamento local dos dados técnicos do sistema (hardware, drivers, Windows Update, aplicativos e métricas pós-reinicialização).
- **Atualizar / Reparar automático:** o instalador detecta instâncias anteriores do **HQ Tech Control Center** no computador e oferece a opção de atualizar ou reparar preservando os dados de manutenção.
- **Nome de arquivo padronizado:** instalador gerado como `HQ Tech Control Center Setup 2.6.2.exe`.

---

## Novidades da Versão v2.6.1

- **Modais centralizados em tela cheia:** corrigido o posicionamento dos modais de reinicialização (`O seu PC será reiniciado`), comparativo pós-reinicialização e atualização do app.
- **Botões manuais de verificação:** adicionado o botão **Atualizar HQ Tech** na barra lateral (acima de Administrador) e o botão rápido de busca ao lado de **Windows Update** na tela inicial.
- **Interface e Identidade HQ Tech refinadas:** títulos padronizados em **Ciano Elétrico (`#00E1FF`)** em todas as abas, transição suave da logo compacta (`HQ`) para a logo completa (`HQ TECH`) ao passar o mouse no menu lateral, remoção de badges redundantes e botões somente com ícones na Home.

---

## Visão Geral

O **HQ Tech Control Center** é um aplicativo desktop desenvolvido com **Electron**, **React**, **TypeScript** e **Vite**, projetado para centralizar a manutenção, performance e atualização de PCs com Windows 11 em uma interface moderna e responsiva.

---

## Principais Recursos

### 1. Dashboard & Sensores em Tempo Real

- Monitoramento ao vivo de **CPU**, **GPU**, **Memória RAM** e **Armazenamento (Disco C:)**.
- Acesso direto às ações principais de manutenção, atualização de programas e verificação de drivers.

### 2. Otimizações do Sistema (com Comparativo Pós-Reinicialização)

- **Manutenção Semanal (8 rotinas fixas):** limpeza de arquivos temporários, cache do Windows Update, otimização de memória RAM, flush de DNS, TRIM de SSD/NVMe, reset de cache da Microsoft Store, logs de eventos e cache temporário de navegadores.
- **Otimização Profunda / Longo Prazo:** ponto de restauração prévio, ajustes de kernel/RAM, desativação segura de serviços pesados e telemetria (mantendo serviços Xbox & Gaming ativos) e aplicação de 24 políticas de privacidade e desempenho (GPEdit).
- **Comparativo Antes vs Depois:** antes de iniciar qualquer otimização, o sistema salva um snapshot (`RAM livre`, `% de uso`, `Disco livre`, `Processos ativos`, `Serviços em execução`). Após a reinicialização obrigatória do PC, ao abrir o app novamente, um modal exibe exatamente o ganho obtido.

### 3. Atualizador Universal de Aplicativos

- Varredura de atualizações via **Winget** (sem loop de pacotes `Unknown`) e integração automática com a **Microsoft Store** (abre em *Downloads e Atualizações* e dispara a verificação via CIM `UpdateScanMethod`).

### 4. Instalador de Programas (188 Aplicativos)

- Catálogo completo organizado por categorias em um índice único geral com filtro suspenso no canto direito:
  - **Navegadores & Comunicação** (Chrome, Brave, Opera, Opera GX, Firefox, Edge, Vivaldi, Discord, Telegram, Zoom, Teams, WhatsApp, Slack, Thunderbird, etc.)
  - **Desenvolvimento** (Git, GitHub Desktop, VS Code, Antigravity IDE, Cursor, Node.js, Python 3, Docker Desktop, MySQL, MinGW, Java, Notepad++, Sublime Text 4, PuTTY, WinSCP, Arduino IDE 2, etc.)
  - **Runtimes (.NET / Java / VC++)** (.NET Framework 4.8.1, .NET Desktop & ASP.NET Core 8/9/10, WebView2, Temurin, Amazon Corretto, Visual C++ Redistributables 2005–2022+)
  - **Monitoramento de Hardware** (CPU-Z, GPU-Z, HWMonitor, CrystalDiskInfo, ASUS GPU Tweak III)
  - **Produtividade & Office** (Microsoft 365 / Office, LibreOffice, OpenOffice, Foxit Reader, SumatraPDF, PDF24 Creator, Calibre, 7-Zip, WinRAR, PeaZip, VLC, Spotify, Dropbox, Google Drive, OneDrive, etc.)
  - **Utilitários & Downloads** (AnyDesk, TeamViewer 15, RustDesk, Wireshark, PowerToys, Tailscale, WireGuard, ZeroTier, WizTree, WinDirStat, Everything, TeraCopy, VirtualBox, qBittorrent, FDM, 3uTools, etc.)
  - **Segurança & Senhas** (Malwarebytes, Bitwarden, 1Password, KeePass, KeePassXC, etc.)
  - **Mídia & Codecs / Design & Edição / Impressão 3D / Jogos / IA & Outros**
- Todos os itens começam desmarcados para seleção livre do usuário e baixam sempre a versão mais recente via **Winget** (ou redirecionam para o site oficial quando não há pacote Winget).

### 5. Windows Update & Drivers da Máquina

- Exibe atualizações pendentes do **Windows Update** (com código KB, tamanho e categoria).
- Detecta automaticamente o hardware instalado (**NVIDIA**, **AMD**, **Intel** e fabricantes de placa-mãe/notebook como **GIGABYTE**, **ASUS**, **MSI**, **ASRock**, **Dell**, **Lenovo**, **HP**, **Acer**, **VAIO**, **Samsung**).
- Identifica se o app oficial (**NVIDIA App**, **AMD Software: Adrenalin Edition**, **Intel Driver & Support Assistant**) já está instalado para abertura direta, ou oferece download/instalação.

### 6. Automação, Tray & Auto-Atualização

- **Execução como Administrador:** configurado com manifesto `requireAdministrator` e elevação automática.
- **System Tray:** ao fechar a janela (`X`), o aplicativo permanece minimizado na bandeja do sistema com menu rápido de botão direito (*Abrir*, *Atualizar Tudo*, *Otimização Semanal*, *Verificar Atualizações*, *Sair*).
- **Notificações & Agendamento:** notifica sobre atualizações disponíveis e lembra/executa manutenções após **7 dias** (semanal) e **90 dias** (profunda).
- **Auto-Atualização:** verifica novas versões diretamente nas Releases oficiais deste repositório no GitHub e baixa/executa o novo instalador automaticamente.

---

## Como Executar Localmente (Desenvolvimento)

### Pré-requisitos

- **Windows 11** (ou Windows 10 64-bit)
- **Node.js** (v18+ recomendado)
- **Winget** (Gerenciador de Pacotes do Windows)

### Passos

```powershell
# 1. Instalar dependências
npm install

# 2. Iniciar em modo de desenvolvimento
npm run dev

# 3. Gerar o instalador Windows (.exe) na pasta release/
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
