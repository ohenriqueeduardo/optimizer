# Changelog — HQ Tech Control Center

Todas as mudanças relevantes do **HQ Tech Control Center** são documentadas neste arquivo.

## [v3.0.0] — 2026-12-22

### Adicionado
- **HUD Interativo da Bandeja (System Tray):** janela flutuante sem moldura (`384×568`) aberta ao clicar ou clicar com o botão direito no ícone da bandeja, com gauges circulares ao vivo de **CPU**, **GPU**, **RAM** e **Disco C:** (polling apenas enquanto visível).
- **Ações Silenciosas em 2º Plano:** *Limpar RAM & Cache*, *Otimização Semanal*, *Otimização Profunda*, *Atualizar Apps (Winget)* e *Verificar Atualizações* executam sem abrir a janela principal, sem forçar reinicialização ou Microsoft Store, e exibem notificação do Windows com o resumo detalhado do resultado.
- **Jump List Silenciosa na Barra de Tarefas:** 4 atalhos rápidos (`Limpar RAM & Cache`, `Atualizar Apps (Silencioso)`, `Otimização Semanal (Silencioso)` e `Verificar Atualizações`) com suporte a inicialização a frio silenciosa.
- **Métricas de Disco em Tempo Real:** leitura direta via `fs.statfsSync` integrada ao `DashboardView` e ao `TrayHud`, com medição real antes/depois para notificações de limpeza.
- **Atualizador Oficial de Drivers WHQL:** varredura via Windows Update Agent com classificação inteligente (`driverRules.ts`), criação automática de Ponto de Restauração, backup automático dos drivers instalados, instalação oficial WHQL e rollback com 1 clique.
- **Ícones em Alta Resolução:** resolução automática de ícones de aplicativos Win32 e Microsoft Store no Atualizador e no Desinstalador.
- **Suíte de Testes Unitários:** testes automatizados para `driverRules`, `wingetParser`, `overlayUtils` e `trayUtils`.

### Alterado
- **Dashboard & Console Redesenhados:** novo layout assimétrico com cartões de ação rápida, histórico recente do Windows Update e drawer de console aprimorado.
- **Manutenções Agendadas Silenciosas:** rotinas de 7 dias e 90 dias agora executam em segundo plano sem abrir o app.
- **Desinstalador:** limpeza profunda aprimorada de pastas residuais, entradas de registro e rastros.
- **Documentação:** `README.md`, `CHANGELOG.md` e `build/license.txt` atualizados para a v3.0.0.

### Corrigido
- **Overlay Gamer HUD:** corrigido o recorte da parte inferior do card em escalas acima de `1.0x` (substituídas classes inexistentes `w-screen`/`h-screen`/`p-1` por estilos explícitos em `OverlayHud.tsx`).
- **PresentMon em Builds Empacotados:** resolução correta do executável em `app.asar.unpacked` no `overlayUtils.ts`.
- **Parser Winget:** tratamento de prefixos (`ad`, `v`) e colunas deslocadas em pacotes como AnyDesk e Visual C++.

### Removido
- Removido o módulo legado de **Stress Test** (`StressTestView.tsx` e `electron/stressTest.ts`).
- Removidas as abas experimentais de Monitoring/Stability Test e código nativo associado antes do fechamento da v3.0.0.

---

## [v2.8.0] — 2026-12-09
- Nova aba de **Configurações** com switches animados no rodapé da barra lateral.
- Inicialização automática com o Windows via **Agendador de Tarefas** (`ONLOGON` com `/RL HIGHEST`).
- Auto-atualização com download automático em segundo plano ao abrir e pop-up para **Reiniciar e Atualizar**.

## [v2.7.0]
- Melhorias de estabilidade, automação e integração de atualizações.

## [v2.6.x]
- Consolidação do catálogo de aplicativos, Overlay Gamer HUD inicial e comparativo pós-reinicialização.
