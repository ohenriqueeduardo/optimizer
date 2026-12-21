# Design Spec: Clean Room OCCT — Monitoramento & Teste de Estabilidade (HQ Tech Control Center)

**Data:** 2026-12-21  
**Status:** Pronto para aprovação (revisado pelo Builder Check)  
**Escopo:** Substituição do `StressTestView` atual por uma suíte completa de **Teste de Estabilidade** (incluindo Disco estilo CrystalDiskInfo + CrystalDiskMark) e adição da aba **Monitoramento** em tempo real (500 ms contínuo), mantendo o design system **HQ Tech** (slate escuro + cyan) e labels em **Português**.

---

## 1. Intenção e Motivação (Por quê)
O `StressTestView.tsx` atual possui testes básicos em JS/Canvas e telemetria limitada via WMI/`nvidia-smi`, o que impede diagnosticar *thermal throttling*, *power throttling*, quedas de clock por núcleo, instabilidade de tensão ou saúde real de SSDs/HDDs.  
O objetivo é trazer para dentro do **HQ Tech Control Center** uma implementação *clean room* inspirada no **OCCT** (Monitoramento + Teste de Estabilidade) e no **CrystalDiskInfo / CrystalDiskMark** (para Armazenamento), usando **exclusivamente dados reais de sensores**.

---

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

### Objetivos
- **Monitoramento contínuo (500 ms):** Coleta de sensores reais de hardware durante **toda a sessão** do app (mesmo quando o usuário estiver em outras abas), alimentando gráficos e estatísticas `Atual / Mín / Méd / Máx`.
- **Teste de Estabilidade pesada:** Módulos **CPU**, **Memória (RAM)**, **3D Padrão**, **3D Adaptativo**, **VRAM**, **Energia (Combinado CPU+GPU)** e **Armazenamento (S.M.A.R.T. + Benchmark)**.
- **Análise de Throttling sem interrupção:** Os testes de estabilidade **nunca param automaticamente** por *thermal/power throttling* ou erro; eles registram marcadores na linha do tempo e mantêm o gráfico rodando para o usuário inspecionar a curva completa.
- **Identidade HQ Tech:** Visual escuro slate/cyan consistente com o restante do aplicativo, **sem header/barra inferior** extra, e todos os textos/labels em **Português (PT-BR)**.

### Não-Objetivos
- Não implementar **Linpack** (explicitamente excluído).
- Não implementar abas extras do OCCT como *Stability Certificate*, *Benchmark de CPU/Mem* ou *System Tuning*.
- Não alterar o funcionamento atual do `Overlay` (mantido isolado por enquanto, embora possa consumir os sensores no futuro).

### Anti-Objetivos
- **Zero dados simulados/mockados:** Se um sensor não existir no hardware do usuário, ele não deve ser inventado nem preenchido com valores fictícios.
- **Zero polling via spawn repetido de PowerShell:** Abrir processos PowerShell a cada 500 ms causaria uso alto de CPU e *jitter* nas medições.

---

## 3. Restrições Técnicas e do Ambiente
- **Plataforma:** Windows 11 x64, Electron 33, React 18, TypeScript, Tailwind CSS.
- **Privilégios:** O aplicativo já exige elevação (`"requestedExecutionLevel": "requireAdministrator"` no `package.json`), permitindo acesso a drivers de sensores de hardware e leitura S.M.A.R.T. via IOCTL.
- **Empacotamento:** `public/bin/**/*` já está configurado em `asarUnpack` no `package.json` (onde já reside `PresentMon.exe`).
- **Toolchains de Build para Binários Nativos (`public/bin/`):**
  - **.NET 8 SDK** (para `HqSensorDaemon.exe` com `LibreHardwareMonitorLib` e `HqStressRunner.exe` com `System.Runtime.Intrinsics.X86` para `SSE`/`AVX`/`AVX2` reais, além de `HqDiskBench.exe` com I/O assíncrono nativo).
  - **Compilador C++ (MinGW-w64 / MSVC / Clang)** para o runner nativo DirectX 12 / Vulkan (`HqGpuStress.exe`), permitindo seleção explícita de adaptador GPU e alocação real de VRAM.
  - **Compatibilidade HVCI (Integridade de Memória):** Suporte ao driver assinado **PawnIO** para leitura de hardware em Windows 11 sem exigir desativação de recursos de segurança.

---

## 4. Abordagens Consideradas

| Abordagem | Descrição | Prós | Contras |
| :--- | :--- | :--- | :--- |
| **A (Escolhida)** | **Daemon Nativo Persistente (`LibreHardwareMonitorLib` em `public/bin/`) + Runners Nativos para CPU/Disk + WebGL2** | Sensores reais completos (VCore, Watts, Hot Spot, RPM, por núcleo), 500 ms fluido via `stdout`, S.M.A.R.T. completo e benchmark I/O multi-queue fiel. | Maior peso de binários em `public/bin/` e necessidade de empacotar DLLs/executáveis. |
| **B** | Apenas WMI / Performance Counters (`PDH`) + `nvidia-smi` + Node `fs` | Sem DLLs de terceiros ou drivers de leitura. | WMI não expõe VCore real, temps por núcleo, fans ou Hot Spot AMD; S.M.A.R.T. e I/O ficam incompletos. |

**Decisão:** **Abordagem A**, aprovada pelo usuário.

---

## 5. Arquitetura e Design Detalhado

### 5.1. Daemon de Sensores Contínuo (`electron/sensorDaemon.ts` + `public/bin/HqSensorDaemon.exe`)
- **Ciclo de vida:** Iniciado automaticamente no boot do Electron (`main.ts` -> `whenReady`) e encerrado limpo no `before-quit`. Reinicia automaticamente com *backoff* caso caia.
- **Coleta (500 ms) e PawnIO:** O `HqSensorDaemon.exe` (.NET 8 + `LibreHardwareMonitorLib`) mantém os handles abertos de CPU, Placa-Mãe, RAM, GPU (NVIDIA/AMD/Intel) e Armazenamento, atualizando os sensores a cada **500 ms** e escrevendo uma linha JSON compacta no `stdout`.
  - **Suporte a PawnIO / HVCI:** Se o acesso ring-0 for bloqueado pelo Windows 11 (HVCI/Defender), o daemon detecta o bloqueio, continua operando em modo degradado com o que o sistema liberar (NVML/`nvidia-smi` + WMI/PDH) e envia uma flag para a UI exibir um aviso com botão de instalação/reparo do driver assinado **PawnIO**.
- **Estado em Memória (Main Process):**
  - Mantém o último snapshot de todos os sensores.
  - Mantém histórico circular em memória para a sessão (ex.: últimos **3600 pontos = 30 minutos** a 500 ms por sensor, suficiente para analisar curvas longas sem vazar RAM).
  - Calcula `min`, `avg`, `max` por sensor desde o início da sessão ou desde o último reset manual (`Resetar Mín/Méd/Máx`).
  - Emite evento IPC `mw:sensor-tick` para o `mainWindow` a cada 500 ms (quando a janela não estiver destruída).
- **Detecção de Throttling:** O backend compara flags/limites reais quando disponíveis (ex.: `Thermal Throttling` / `Power Limit` reportados por sensores da CPU/GPU ou queda brusca de clock sob carga >= 90% com temperatura próxima ao limite) e registra eventos de throttling com timestamp para marcação nos gráficos.

### 5.2. Barra de Resumo no Topo (Summary Header)
- Exibida no topo das telas **Monitoramento** e **Teste de Estabilidade** (sem barra/header inferior).
- Cards compactos no padrão HQ Tech (borda slate, destaque cyan):
  1. **Processador (CPU):** Nome do modelo, Temperatura (°C), VCore (V), Potência (W), Uso (%), Clock efetivo/médio (MHz) + mini sparkline em tempo real.
  2. **Memória (RAM):** Uso (%) e MB/GB em uso / Total (+ temperatura se o módulo possuir sensor SPD).
  3. **Placa de Vídeo (GPU):** Nome do modelo, Temperatura (°C), Tensão (V), Potência (W), Uso (%), Clock (MHz), VRAM usada (MB).

### 5.3. Aba Monitoramento (`src/components/MonitoringView.tsx`)
Layout dividido em duas colunas principais abaixo da barra de resumo:
- **Painel Esquerdo (Árvore de Sensores):**
  - Campo de busca por texto (`Filtrar sensores...`).
  - Botões de filtro rápido por categoria: `Todos`, `Temperatura`, `Tensão`, `Potência`, `Ventoinha (RPM)`, `Clock`, `Carga (%)`.
  - Botão `Resetar Mín/Méd/Máx` e botão `Exportar CSV`.
  - Tabela/Árvore expansível agrupada por dispositivo (`CPU`, `Placa-Mãe`, `Memória`, `GPU`, `Armazenamento`), com **checkbox** por sensor e colunas: `Nome | Atual | Mín | Méd | Máx`.
  - Por padrão, os principais sensores (CPU Temp, CPU Clock, CPU Power, GPU Temp, GPU Hot Spot, GPU Power, GPU Clock, RAM Uso) já vêm marcados para exibição imediata.
- **Painel Direito (Grid de Gráficos em Tempo Real):**
  - Renderiza um card de gráfico (Canvas/SVG leve de alta performance para 500 ms) para cada sensor marcado na árvore.
  - Exibe título do sensor, valor atual destacado, escala dinâmica e tooltip ao passar o mouse (mostrando valor exato e horário).
  - Marcadores visuais verticais quando ocorrer evento de *throttling* ou erro durante um teste ativo.

### 5.4. Aba Teste de Estabilidade (`src/components/StabilityTestView.tsx`, substituindo `StressTestView.tsx`)
Layout com seletor de módulo à esquerda/topo, controles de execução + duração (`Contínuo`, `15m`, `30m`, `1h`), botão `Iniciar / Parar`, e visualização em tempo real das métricas + gráficos de curva (reaproveitando os dados do daemon de 500 ms):

1. **CPU:**
   - Configurações: Conjunto de Dados (`Pequeno`, `Médio`, `Grande`), Modo (`Normal`, `Extremo`), Tipo de Carga (`Estável`, `Variável`), Conjunto de Instruções (`Auto`, `SSE`, `AVX`, `AVX2`), Threads (`Auto` ou manual).
   - Runner nativo dedicado (`HqStressRunner.exe` em .NET 8 em `public/bin/`) utilizando `System.Runtime.Intrinsics.X86` (`SSE`, `AVX`, `AVX2`) para carga real de FPU/cache com verificação de integridade matemática entre passes (contabiliza erros sem parar o teste).
2. **Memória (RAM):**
   - Configuração: Percentual da RAM livre a alocar (ex.: `50%`, `75%`, `90%`).
   - Runner dedicado alocando blocos contíguos e validando padrões de bits continuamente, reportando largura de banda (GB/s) e contagem de erros sem parar o teste.
3. **3D Padrão & 3D Adaptativo (GPU — Runner Nativo DX12/Vulkan):**
   - Executado por `HqGpuStress.exe` (C++ nativo em `public/bin/`) com seleção explícita da GPU alvo (iGPU vs dGPU), reportando FPS, frametime (ms) e carga de shader sem as limitações do Chromium/ANGLE.
   - **3D Padrão:** Renderização/compute pesada contínua em carga máxima.
   - **3D Adaptativo:** Varia dinamicamente a intensidade da carga (degraus de 20% a 100%) para testar transientes de clock e tensão da GPU.
4. **VRAM (Runner Nativo DX12/Vulkan):**
   - Alocação progressiva direta na memória de vídeo física da GPU selecionada (até o limite seguro reportado pelo adaptador) com escrita e leitura de verificação via compute/staging buffers para detectar corrupção de VRAM.
5. **Energia (Combinado):**
   - Executa simultaneamente `HqStressRunner.exe` (CPU Extremo) + `HqGpuStress.exe` (3D Padrão) para levar fonte (PSU), VRMs e sistema de refrigeração ao consumo máximo combinado.
6. **Armazenamento (CrystalDiskInfo + CrystalDiskMark):**
   - **Visão 1 — Saúde e S.M.A.R.T. (estilo CrystalDiskInfo):**
     - Barra superior de seleção de unidades físicas (`C:`, `D:`, etc.) mostrando badge de Saúde (`Saudável`, `Atenção`, `Crítico`), % de vida restante e Temperatura (°C).
     - Painel de informações do drive: Modelo, Firmware, Número de Série, Interface, Modo de Transferência, Letra(s), Padrão, Recursos (`S.M.A.R.T., TRIM, NCQ`, etc.), Total de Escritas (GB), Taxa de Rotação (`SSD` ou RPM), Contagem de Inicializações e Horas Ligado.
     - Tabela S.M.A.R.T. completa (`ID | Nome do Atributo | Atual | Pior | Limite | Valores Brutos` com indicador de status por linha), alimentada por `smartctl.exe` (`--json`) em `public/bin/`.
   - **Visão 2 — Benchmark de Disco (estilo CrystalDiskMark):**
     - Controles: Passagens (`1`, `3`, `5`), Tamanho do arquivo de teste (`256 MiB`, `1 GiB`, `4 GiB`), Unidade alvo (`C:`, etc.), Unidade de medida (`MB/s`).
     - Botão `Todos` + botões individuais para cada perfil:
       - `SEQ1M Q8T1` (Sequencial 1 MiB, Fila 8, 1 Thread)
       - `SEQ128K Q32T1` (Sequencial 128 KiB, Fila 32, 1 Thread)
       - `RND4K Q32T16` (Aleatório 4 KiB, Fila 32, 16 Threads)
       - `RND4K Q1T1` (Aleatório 4 KiB, Fila 1, 1 Thread)
     - Barras de resultado lado a lado para **Leitura (MB/s)** e **Escrita (MB/s)**, executadas por `HqDiskBench.exe` (I/O direto assíncrono / multi-thread sem cache do SO) em `public/bin/`.
     - **Regras de Segurança (decisão de design):** Verificação prévia de espaço livre mínimo (`tamanho do teste + 2 GiB`), aviso não bloqueante ao testar a unidade do sistema (`C:`), e limpeza automática de arquivos temporários órfãos (`.hqbench.tmp`) na inicialização do app.

### 5.5. Navegação (`Sidebar.tsx` & `App.tsx`)
- Substituir o item `stress` (`Teste de Estresse`) por:
  - `monitoring` -> **Monitoramento**
  - `stability` -> **Teste de Estabilidade**
- Remover `StressTestView.tsx` após migração completa e limpar referências antigas de IPC se não forem mais usadas.

---

## 6. Pontos em Aberto para o Construtor (Builder)
- Escolha exata da biblioteca de gráficos em React (Canvas 2D customizado otimizado para 500 ms é preferível para evitar overhead de DOM/SVG com muitos gráficos simultâneos).
- Estrutura exata dos contratos TypeScript em `src/types/ipc.ts` e canais IPC em `electron/preload.ts`.
- Estratégia de obtenção/compilação dos binários de `public/bin/` (`LibreHardwareMonitorLib.dll`, `smartctl.exe`, `HqSensorDaemon.exe`, `HqStressRunner.exe`, `HqDiskBench.exe`) e atualização de scripts de build/testes.
