import { OptimizationTask, InstallAppItem } from '../types/ipc';

export const WEEKLY_OPTIMIZATION_TASKS: OptimizationTask[] = [
  {
    id: 'weekly_temp_recycle',
    mode: 'weekly',
    category: 'Limpeza de Armazenamento',
    title: 'Limpeza de Arquivos Temporários, Prefetch e Lixeira',
    description: 'Remove arquivos inúteis das pastas %TEMP%, C:\\Windows\\Temp, C:\\Windows\\Prefetch e esvazia a Lixeira do sistema.',
    impact: 'Alto',
    recommended: true,
    requiresAdmin: true,
    commands: [
      'Remove-Item -Path "$env:TEMP\\*" -Recurse -Force -ErrorAction SilentlyContinue',
      'Remove-Item -Path "C:\\Windows\\Temp\\*" -Recurse -Force -ErrorAction SilentlyContinue',
      'Remove-Item -Path "C:\\Windows\\Prefetch\\*" -Recurse -Force -ErrorAction SilentlyContinue',
      'Clear-RecycleBin -Force -ErrorAction SilentlyContinue'
    ]
  },
  {
    id: 'weekly_wu_cache',
    mode: 'weekly',
    category: 'Limpeza de Armazenamento',
    title: 'Limpeza de Cache do Windows Update (SoftwareDistribution)',
    description: 'Pausa temporariamente os serviços wuauserv e bits, limpa pacotes antigos baixados em SoftwareDistribution\\Download e reinicia os serviços.',
    impact: 'Alto',
    recommended: true,
    requiresAdmin: true,
    commands: [
      'Stop-Service -Name wuauserv, bits -Force -ErrorAction SilentlyContinue',
      'Remove-Item -Path "C:\\Windows\\SoftwareDistribution\\Download\\*" -Recurse -Force -ErrorAction SilentlyContinue',
      'Start-Service -Name wuauserv, bits -ErrorAction SilentlyContinue'
    ]
  },
  {
    id: 'weekly_ram_workingset',
    mode: 'weekly',
    category: 'Memória RAM',
    title: 'Otimização Imediata de Cache de Memória RAM (Working Set)',
    description: 'Força a coleta de lixo (.NET GC) e libera páginas ociosas de processos em segundo plano na memória RAM.',
    impact: 'Alto',
    recommended: true,
    requiresAdmin: false,
    commands: [
      '[System.GC]::Collect(); [System.GC]::WaitForPendingFinalizers(); Get-Process | ForEach-Object { try { $_.MinWorkingSet = [IntPtr](-1) } catch {} }'
    ]
  },
  {
    id: 'weekly_network_dns',
    mode: 'weekly',
    category: 'Rede & Conectividade',
    title: 'Limpeza de Cache DNS e Otimização de Sockets de Rede',
    description: 'Executa flushdns para eliminar rotas antigas ou corrompidas e limpa o cache ARP/NetBIOS sem derrubar sua conexão ativa.',
    impact: 'Médio',
    recommended: true,
    requiresAdmin: true,
    commands: [
      'ipconfig /flushdns | Out-Null',
      'nbtstat -R | Out-Null'
    ]
  },
  {
    id: 'weekly_ssd_trim',
    mode: 'weekly',
    category: 'Disco & SSD',
    title: 'Otimização de SSD / Disco Rígido (Comando TRIM / ReTrim)',
    description: 'Executa o comando nativo de otimização de unidade (defrag C: /O) aplicando TRIM em SSDs/NVMe para manter a velocidade máxima de leitura e escrita.',
    impact: 'Alto',
    recommended: true,
    requiresAdmin: true,
    commands: [
      'defrag C: /O | Out-Null'
    ]
  },
  {
    id: 'weekly_wsreset',
    mode: 'weekly',
    category: 'Sistema & Loja',
    title: 'Limpeza do Cache da Microsoft Store (WSReset)',
    description: 'Redefine o cache da Microsoft Store sem apagar seus aplicativos instalados, corrigindo lentidões e travamentos de downloads.',
    impact: 'Médio',
    recommended: true,
    requiresAdmin: false,
    commands: [
      'Start-Process -FilePath "wsreset.exe" -WindowStyle Hidden -Wait -ErrorAction SilentlyContinue',
      'Stop-Process -Name "WinStore.App" -Force -ErrorAction SilentlyContinue'
    ]
  },
  {
    id: 'weekly_event_logs',
    mode: 'weekly',
    category: 'Logs do Sistema',
    title: 'Limpeza Completa de Logs de Eventos (Event Viewer)',
    description: 'Limpa milhares de registros antigos acumulados no Visualizador de Eventos do Windows (wevtutil).',
    impact: 'Médio',
    recommended: false,
    requiresAdmin: true,
    commands: [
      'wevtutil el | ForEach-Object { wevtutil cl "$_" 2>$null }'
    ]
  },
  {
    id: 'weekly_browser_caches',
    mode: 'weekly',
    category: 'Navegadores',
    title: 'Limpeza de Cache Temporário de Navegadores (Chrome / Edge)',
    description: 'Limpa apenas os arquivos de cache de mídia/código (Code Cache e GPUCache) do Chrome e Edge, mantendo senhas, histórico e sessões intactos.',
    impact: 'Médio',
    recommended: true,
    requiresAdmin: false,
    commands: [
      'Remove-Item -Path "$env:LOCALAPPDATA\\Google\\Chrome\\User Data\\Default\\Cache\\Cache_Data\\*" -Recurse -Force -ErrorAction SilentlyContinue',
      'Remove-Item -Path "$env:LOCALAPPDATA\\Google\\Chrome\\User Data\\Default\\Code Cache\\*" -Recurse -Force -ErrorAction SilentlyContinue',
      'Remove-Item -Path "$env:LOCALAPPDATA\\Microsoft\\Edge\\User Data\\Default\\Cache\\Cache_Data\\*" -Recurse -Force -ErrorAction SilentlyContinue',
      'Remove-Item -Path "$env:LOCALAPPDATA\\Microsoft\\Edge\\User Data\\Default\\Code Cache\\*" -Recurse -Force -ErrorAction SilentlyContinue'
    ]
  }
];

export const DEEP_OPTIMIZATION_TASKS: OptimizationTask[] = [
  {
    id: 'deep_restore_point',
    mode: 'deep',
    category: '1. Segurança & Backup',
    title: 'Criar Ponto de Restauração e Backup Prévio do Registro',
    description: 'Ativa a Restauração do Sistema no drive C:\\ e cria um Ponto de Restauração oficial antes de aplicar otimizações profundas.',
    impact: 'Segurança',
    recommended: true,
    requiresAdmin: true,
    commands: [
      'Enable-ComputerRestore -Drive "C:\\" -ErrorAction SilentlyContinue',
      'Checkpoint-Computer -Description "MW Control Center - Otimizacao Profunda" -RestorePointType "MODIFY_SETTINGS" -ErrorAction SilentlyContinue'
    ]
  },
  {
    id: 'deep_ram_management',
    mode: 'deep',
    category: '2. Memória RAM & Kernel',
    title: 'Otimização Avançada de Gerenciamento de Memória RAM',
    description: 'Configura LargeSystemCache=0 (prioriza programas), DisablePagingExecutive=1 (mantém kernel/drivers na RAM) e ClearPageFileAtShutdown=0.',
    impact: 'Crítico',
    recommended: true,
    requiresAdmin: true,
    commands: [
      'reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Memory Management" /v LargeSystemCache /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Memory Management" /v DisablePagingExecutive /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Memory Management" /v ClearPageFileAtShutdown /t REG_DWORD /d 0 /f | Out-Null'
    ]
  },
  {
    id: 'deep_services_telemetry',
    mode: 'deep',
    category: '3. Serviços & Telemetria (Xbox Protegido)',
    title: 'Desativar Serviços Pesados e Telemetria (Mantendo Xbox & Gaming)',
    description: 'Desativa DiagTrack, dmwappushsvc, SysMain (Superfetch), PcaSvc, MapsBroker, PushToInstall, WerSvc, Fax, RemoteRegistry e WSearch, mantendo Xbox Live e GamingServices ativos!',
    impact: 'Crítico',
    recommended: true,
    requiresAdmin: true,
    commands: [
      'sc.exe config DiagTrack start= disabled | Out-Null; sc.exe stop DiagTrack | Out-Null',
      'sc.exe config dmwappushsvc start= disabled | Out-Null; sc.exe stop dmwappushsvc | Out-Null',
      'sc.exe config SysMain start= disabled | Out-Null; sc.exe stop SysMain | Out-Null',
      'sc.exe config PcaSvc start= disabled | Out-Null; sc.exe stop PcaSvc | Out-Null',
      'sc.exe config MapsBroker start= disabled | Out-Null; sc.exe stop MapsBroker | Out-Null',
      'sc.exe config PushToInstall start= disabled | Out-Null; sc.exe stop PushToInstall | Out-Null',
      'sc.exe config WerSvc start= disabled | Out-Null; sc.exe stop WerSvc | Out-Null',
      'sc.exe config DoSvc start= demand | Out-Null; sc.exe stop DoSvc | Out-Null',
      'sc.exe config Fax start= disabled | Out-Null; sc.exe config RemoteRegistry start= disabled | Out-Null; sc.exe stop RemoteRegistry | Out-Null',
      'sc.exe config RetailDemo start= disabled | Out-Null; sc.exe config lfsvc start= disabled | Out-Null; sc.exe stop lfsvc | Out-Null',
      'sc.exe config WSearch start= disabled | Out-Null; sc.exe stop WSearch | Out-Null',
      'sc.exe config XblAuthManager start= demand | Out-Null; sc.exe config XblGameSave start= demand | Out-Null; sc.exe config XboxNetApiSvc start= demand | Out-Null; sc.exe config XboxGipSvc start= demand | Out-Null',
      'sc.exe config GamingServices start= auto | Out-Null; sc.exe config GamingServicesNet start= auto | Out-Null'
    ]
  },
  {
    id: 'deep_gpedit_24_policies',
    mode: 'deep',
    category: '4. Políticas de Grupo (GPEdit 24 Telas)',
    title: 'Aplicar as 24 Políticas de Grupo GPEdit (Privacidade & Bloqueio de Background)',
    description: 'Bloqueia execução de apps UWP em segundo plano (libera muita RAM!), desativa coleta de dados, AppCompat, conteúdo em nuvem, localização, Bing no Iniciar, Relatório de Erros e ID de Anúncio.',
    impact: 'Crítico',
    recommended: true,
    requiresAdmin: true,
    commands: [
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection" /v AllowTelemetry /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection" /v MaxTelemetryAllowed /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection" /v DoNotShowFeedbackNotifications /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppCompat" /v DisableUAR /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppCompat" /v AITEnable /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppCompat" /v DisableEngine /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppCompat" /v DisablePCA /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppCompat" /v DisableInventory /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent" /v DisableCloudOptimizedContent /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent" /v DisableConsumerAccountStateContent /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent" /v DisableSoftLanding /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent" /v DisableWindowsConsumerFeatures /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Speech" /v AllowSpeechModelUpdate /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Explorer" /v DisableGraphRecentItems /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\PushToInstall" /v DisablePushToInstall /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\LocationAndSensors" /v DisableWindowsLocationProvider /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\FindMyDevice" /v AllowFindMyDevice /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\WindowsStore" /v AutoDownload /t REG_DWORD /d 2 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Windows Search" /v ConnectedSearchPrivacy /t REG_DWORD /d 3 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Windows Search" /v DisableWebSearch /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppPrivacy" /v LetAppsRunInBackground /t REG_DWORD /d 2 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppPrivacy" /v LetAppsAccessMotion /t REG_DWORD /d 2 /f | Out-Null',
      'reg add "HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications" /v GlobalUserDisabled /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Windows Error Reporting" /v Disabled /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Windows Error Reporting" /v LoggingDisabled /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\SettingSync" /v DisableSettingSync /t REG_DWORD /d 2 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Dsh" /v AllowNewsAndInterests /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU" /v AUOptions /t REG_DWORD /d 2 /f | Out-Null',
      'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\Explorer" /v NoRecentDocsHistory /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\AdvertisingInfo" /v DisabledByGroupPolicy /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System" /v EnableActivityFeed /t REG_DWORD /d 0 /f | Out-Null'
    ]
  },
  {
    id: 'deep_win11_ai_26h2',
    mode: 'deep',
    category: '5. IA do Windows 11 (25H2 / 26H2)',
    title: 'Desativar IA em Segundo Plano (Windows Recall, Click to Do, Copilot e Pesquisa Agêntica)',
    description: 'Bloqueia a captura contínua de tela do Windows Recall, Click to Do, análise de dados por IA e remove o botão/processo do Copilot.',
    impact: 'Alto',
    recommended: true,
    requiresAdmin: true,
    commands: [
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsAI" /v AllowRecallEnablement /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsAI" /v DisableAIDataAnalysis /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsAI" /v DisableClickToDo /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsAI" /v DisableSettingsSearchEngine /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsAI" /v DisableAgenticSettingsSearch /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsRecall" /v DisableRecall /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsCopilot" /v TurnOffWindowsCopilot /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v ShowCopilotButton /t REG_DWORD /d 0 /f | Out-Null'
    ]
  },
  {
    id: 'deep_edge_webview',
    mode: 'deep',
    category: '6. Microsoft Edge & WebView2',
    title: 'Desativar Inicialização Rápida e Processos em 2º Plano do Edge (Economia de até 1.5 GB RAM)',
    description: 'Impede que o Microsoft Edge mantenha dezenas de processos msedge.exe rodando em segundo plano quando o navegador está fechado.',
    impact: 'Crítico',
    recommended: true,
    requiresAdmin: true,
    commands: [
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge" /v StartupBoostEnabled /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge" /v BackgroundModeEnabled /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge" /v HubsSidebarEnabled /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge" /v WebWidgetAllowed /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\MicrosoftEdge\\TabPreloader" /v AllowTabPreloading /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\MicrosoftEdge\\Main" /v AllowPrelaunch /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization" /v DODownloadMode /t REG_DWORD /d 0 /f | Out-Null'
    ]
  },
  {
    id: 'deep_remove_bloatware',
    mode: 'deep',
    category: '7. Remoção de Bloatware',
    title: 'Remover Bloatware pré-instalado (Preservando Xbox, TCUI e Microsoft Store)',
    description: 'Remove BingNews, BingWeather, Solitaire, 3DViewer, MixedReality, People, Skype, Clipchamp, FeedbackHub, Maps e Cortana.',
    impact: 'Alto',
    recommended: true,
    requiresAdmin: true,
    commands: [
      '$bloat = @("*BingWeather*","*BingNews*","*BingFinance*","*BingSports*","*MicrosoftSolitaireCollection*","*Microsoft3DViewer*","*MixedReality.Portal*","*People*","*SkypeApp*","*Clipchamp*","*GetStarted*","*MicrosoftOfficeHub*","*PowerAutomateDesktop*","*WindowsMaps*","*WindowsFeedbackHub*","*549981C3F5F10*"); foreach ($app in $bloat) { Get-AppxPackage $app -ErrorAction SilentlyContinue | Remove-AppxPackage -ErrorAction SilentlyContinue }'
    ]
  },
  {
    id: 'deep_power_plan',
    mode: 'deep',
    category: '8. Energia & Desempenho',
    title: 'Ativar Plano de Energia Alto Desempenho e Desativar Hibernação / Fast Startup',
    description: 'Ativa o perfil oficial de Alto Desempenho da CPU, desativa a hibernação (libera gigabytes do hiberfil.sys) e evita bugs de uptime do Fast Startup.',
    impact: 'Alto',
    recommended: true,
    requiresAdmin: true,
    commands: [
      'powercfg /duplicatescheme 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c | Out-Null',
      'powercfg /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c | Out-Null',
      'powercfg /hibernate off | Out-Null',
      'reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power" /v HiberbootEnabled /t REG_DWORD /d 0 /f | Out-Null'
    ]
  },
  {
    id: 'deep_visual_effects',
    mode: 'deep',
    category: '9. Efeitos Visuais & DWM',
    title: 'Otimizar Efeitos Visuais, Transparência e Animações DWM',
    description: 'Desativa transparência pesada do Mica/Acrylic, zera o delay de abertura de menus e desativa animações desnecessárias da barra de tarefas.',
    impact: 'Médio',
    recommended: true,
    requiresAdmin: false,
    commands: [
      'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VisualEffects" /v VisualFXSetting /t REG_DWORD /d 2 /f | Out-Null',
      'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize" /v EnableTransparency /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKCU\\Control Panel\\Desktop" /v MenuShowDelay /t REG_SZ /d 0 /f | Out-Null',
      'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v TaskbarAnimations /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKCU\\Software\\Microsoft\\Windows\\DWM" /v EnableAeroPeek /t REG_DWORD /d 0 /f | Out-Null'
    ]
  },
  {
    id: 'deep_explorer_taskbar',
    mode: 'deep',
    category: '10. Barra de Tarefas & Explorer Pro',
    title: 'Limpar Barra de Tarefas, Menu Clássico, Mostrar Extensões e Botão Finalizar Tarefa',
    description: 'Remove Widgets/Chat da barra, ativa opção "Finalizar Tarefa" na barra de tarefas, abre Explorer em "Este Computador" e mostra extensões de arquivos.',
    impact: 'Médio',
    recommended: true,
    requiresAdmin: false,
    commands: [
      'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v TaskbarDa /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v TaskbarMn /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v ShowTaskViewButton /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v LaunchTo /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v HideFileExt /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced\\TaskbarDeveloperSettings" /v TaskbarEndTask /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager" /v SilentInstalledAppsEnabled /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Explorer" /v HideRecommendedSection /t REG_DWORD /d 1 /f | Out-Null'
    ]
  },
  {
    id: 'deep_gaming_hags',
    mode: 'deep',
    category: '11. Gaming, Latência & HAGS',
    title: 'Ativar GPU Scheduling (HAGS), Prioridade Multimedia para Jogos e Raw Mouse Input',
    description: 'Ativa agendamento de GPU acelerado por hardware, remove NetworkThrottlingIndex, define prioridade Alta de GPU/CPU para Jogos e desativa aceleração do mouse.',
    impact: 'Alto',
    recommended: true,
    requiresAdmin: true,
    commands: [
      'reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers" /v HwSchMode /t REG_DWORD /d 2 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" /v NetworkThrottlingIndex /t REG_DWORD /d 4294967295 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" /v SystemResponsiveness /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "GPU Priority" /t REG_DWORD /d 8 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "Priority" /t REG_DWORD /d 6 /f | Out-Null',
      'reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "Scheduling Category" /t REG_SZ /d "High" /f | Out-Null',
      'reg add "HKCU\\Control Panel\\Mouse" /v MouseSpeed /t REG_SZ /d 0 /f | Out-Null',
      'reg add "HKCU\\Control Panel\\Mouse" /v MouseThreshold1 /t REG_SZ /d 0 /f | Out-Null',
      'reg add "HKCU\\Control Panel\\Mouse" /v MouseThreshold2 /t REG_SZ /d 0 /f | Out-Null'
    ]
  },
  {
    id: 'deep_disable_vbs',
    mode: 'deep',
    category: '12. Virtualização & Isolamento de Núcleo (Opcional)',
    title: 'Desativar VBS e Isolamento de Núcleo (Ganho de FPS em Jogos)',
    description: 'Desativa a Segurança Baseada em Virtualização (VBS/HVCI) para ganho extra de desempenho em jogos. (Desmarque se usar WSL2 ou Docker diariamente).',
    impact: 'Alto',
    recommended: false,
    requiresAdmin: true,
    commands: [
      'reg add "HKLM\\System\\CurrentControlSet\\Control\\DeviceGuard" /v EnableVirtualizationBasedSecurity /t REG_DWORD /d 0 /f | Out-Null',
      'reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\DeviceGuard\\Scenarios\\HypervisorEnforcedCodeIntegrity" /v Enabled /t REG_DWORD /d 0 /f | Out-Null'
    ]
  },
  {
    id: 'deep_restore_xbox_tcui',
    mode: 'deep',
    category: '13. Reparo de Serviços de Jogos (Reversão Xbox/TCUI)',
    title: 'Garantir / Restaurar Serviços Xbox Live, TCUI, Game Bar e GamingServices',
    description: 'Executa o script de reparo (reverter_xbox_tcui.bat) reativando XblAuthManager, XblGameSave, GamingServices e re-registrando pacotes Appx Xbox e TCUI.',
    impact: 'Segurança',
    recommended: true,
    requiresAdmin: true,
    commands: [
      'sc.exe config XblAuthManager start= demand | Out-Null; sc.exe start XblAuthManager | Out-Null',
      'sc.exe config XblGameSave start= demand | Out-Null; sc.exe start XblGameSave | Out-Null',
      'sc.exe config XboxNetApiSvc start= demand | Out-Null; sc.exe start XboxNetApiSvc | Out-Null',
      'sc.exe config XboxGipSvc start= demand | Out-Null; sc.exe start XboxGipSvc | Out-Null',
      'sc.exe config GamingServices start= auto | Out-Null; sc.exe start GamingServices | Out-Null',
      'sc.exe config GamingServicesNet start= auto | Out-Null; sc.exe start GamingServicesNet | Out-Null',
      'reg delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\GameDVR" /v AllowGameDVR /f 2>$null | Out-Null',
      'reg add "HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\GameDVR" /v AppCaptureEnabled /t REG_DWORD /d 1 /f | Out-Null',
      'reg add "HKCU\\System\\GameConfigStore" /v GameDVR_Enabled /t REG_DWORD /d 1 /f | Out-Null',
      'Get-AppxPackage -AllUsers *Xbox* -ErrorAction SilentlyContinue | ForEach-Object { Add-AppxPackage -DisableDevelopmentMode -Register "$($_.InstallLocation)\\AppXManifest.xml" -ErrorAction SilentlyContinue }',
      'Get-AppxPackage -AllUsers *TCUI* -ErrorAction SilentlyContinue | ForEach-Object { Add-AppxPackage -DisableDevelopmentMode -Register "$($_.InstallLocation)\\AppXManifest.xml" -ErrorAction SilentlyContinue }'
    ]
  }
];

export const INSTALLABLE_APPS: InstallAppItem[] = [
  // Navegadores & Comunicação
  {
    id: 'chrome',
    name: 'Google Chrome',
    wingetId: 'Google.Chrome',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://www.google.com/chrome/',
    description: 'Navegador web rápido e seguro da Google.',
    silent: true
  },
  {
    id: 'brave',
    name: 'Brave Browser',
    wingetId: 'Brave.Brave',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://brave.com/download/',
    description: 'Navegador focado em privacidade com bloqueador de anúncios e rastreadores nativo.',
    silent: true
  },
  {
    id: 'operagx',
    name: 'Opera GX',
    wingetId: 'Opera.OperaGX',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://www.opera.com/gx',
    description: 'Navegador gamer com limitadores de CPU, RAM e rede integrados.',
    silent: true
  },
  {
    id: 'telegram',
    name: 'Telegram Desktop',
    wingetId: 'Telegram.TelegramDesktop',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://desktop.telegram.org/',
    description: 'Mensageiro rápido e sincronizado na nuvem.',
    silent: true
  },
  {
    id: 'discord',
    name: 'Discord',
    wingetId: 'Discord.Discord',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://discord.com/download',
    description: 'Comunicação por voz, vídeo e texto para comunidades e jogos.',
    silent: true
  },

  // Desenvolvimento
  {
    id: 'git',
    name: 'Git',
    wingetId: 'Git.Git',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://git-scm.com/install/windows',
    description: 'Sistema de controle de versão distribuído.',
    silent: true
  },
  {
    id: 'github_desktop',
    name: 'GitHub Desktop',
    wingetId: 'GitHub.GitHubDesktop',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://desktop.github.com/download/',
    description: 'Interface gráfica oficial para gerenciamento de repositórios Git/GitHub.',
    silent: true
  },
  {
    id: 'vscode',
    name: 'Visual Studio Code',
    wingetId: 'Microsoft.VisualStudioCode',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://code.visualstudio.com/',
    description: 'Editor de código-fonte leve e poderoso da Microsoft.',
    silent: true
  },
  {
    id: 'antigravity',
    name: 'Antigravity IDE',
    wingetId: 'Google.AntigravityIDE',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://antigravity.google/download',
    description: 'IDE Agêntica de nova geração da Google.',
    silent: true
  },
  {
    id: 'nodejs',
    name: 'Node.js',
    wingetId: 'OpenJS.NodeJS',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://nodejs.org/',
    description: 'Ambiente de execução JavaScript server-side.',
    silent: true
  },
  {
    id: 'python3',
    name: 'Python 3',
    wingetId: 'Python.Python.3',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://www.python.org/downloads/',
    description: 'Linguagem de programação versátil para automação, IA e backends.',
    silent: true
  },
  {
    id: 'docker',
    name: 'Docker Desktop',
    wingetId: 'Docker.DockerDesktop',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://www.docker.com/products/docker-desktop/',
    description: 'Containers e virtualização de ambientes para desenvolvedores.',
    silent: true
  },
  {
    id: 'java_jre',
    name: 'Java 8 (JRE)',
    wingetId: 'Oracle.JavaRuntimeEnvironment',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://www.java.com/pt-BR/download/',
    description: 'Ambiente de execução Java necessário para aplicações .jar e sistemas legados.',
    silent: true
  },
  {
    id: 'mingw',
    name: 'MinGW / WinLibs GCC',
    wingetId: 'BrechtSanders.WinLibs.POSIX.UCRT',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://winlibs.com/',
    description: 'Compilador GCC/G++ (C e C++) nativo para Windows.',
    silent: true
  },
  {
    id: 'mysql',
    name: 'MySQL',
    wingetId: 'Oracle.MySQL',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://dev.mysql.com/downloads/installer/',
    description: 'Sistema gerenciador de banco de dados relacional MySQL oficial.',
    silent: true
  },
  {
    id: 'brmodelo',
    name: 'brModelo',
    wingetId: '',
    category: 'Desenvolvimento',
    fallbackUrl: 'http://www.sis4.com/brModelo/download.html',
    description: 'Ferramenta clássica para modelagem conceitual e lógica de bancos de dados (requer Java).',
    silent: false,
    note: 'Download via site oficial (arquivo .jar)'
  },

  // Produtividade & Office
  {
    id: 'office365',
    name: 'Microsoft 365 (Office)',
    wingetId: 'Microsoft.Office',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.office.com/',
    description: 'Pacote Office completo (Word, Excel, PowerPoint, Outlook).',
    silent: true
  },
  {
    id: 'calibre',
    name: 'Calibre',
    wingetId: 'calibre.calibre',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://calibre-ebook.com/download_windows',
    description: 'Gerenciador completo de e-books, leitor e conversor de formatos (EPUB, PDF, MOBI).',
    silent: true
  },
  {
    id: 'winrar',
    name: 'WinRAR',
    wingetId: 'RARLab.WinRAR',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.win-rar.com/download.html?&L=9',
    description: 'Compactador e descompactador de arquivos .RAR e .ZIP.',
    silent: true
  },
  {
    id: 'revo',
    name: 'Revo Uninstaller Free',
    wingetId: 'VSRevoGroup.RevoUninstallerFree',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.revouninstaller.com/revo-uninstaller-free-download/',
    description: 'Desinstalador avançado que limpa sobras de arquivos e registro.',
    silent: true
  },
  {
    id: 'vlc',
    name: 'VLC Media Player',
    wingetId: 'VideoLAN.VLC',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.videolan.org/vlc/',
    description: 'Reprodutor multimídia universal com todos os codecs integrados.',
    silent: true
  },
  {
    id: 'spotify',
    name: 'Spotify',
    wingetId: 'Spotify.Spotify',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.spotify.com/download/',
    description: 'Streaming de músicas e podcasts.',
    silent: true
  },

  // Utilitários & Downloads
  {
    id: 'anydesk',
    name: 'AnyDesk',
    wingetId: 'AnyDesk.AnyDesk',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://anydesk.com/pt/downloads/windows',
    description: 'Acesso remoto leve e rápido para suporte técnico e controle de PCs.',
    silent: true
  },
  {
    id: 'fdm',
    name: 'Free Download Manager (FDM)',
    wingetId: 'SoftDeluxe.FreeDownloadManager',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.freedownloadmanager.org/download.htm',
    description: 'Acelerador e gerenciador moderno de downloads e torrents.',
    silent: true
  },
  {
    id: 'qbittorrent',
    name: 'qBittorrent',
    wingetId: 'qBittorrent.qBittorrent',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.qbittorrent.org/download',
    description: 'Cliente BitTorrent leve, de código aberto e livre de anúncios.',
    silent: true
  },
  {
    id: 'utorrent',
    name: 'uTorrent',
    wingetId: '',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.utorrent.com/intl/pt/downloads/win/',
    description: 'Cliente BitTorrent clássico para Windows.',
    silent: false,
    note: 'Download direto pelo site oficial'
  },
  {
    id: '3utools',
    name: '3uTools',
    wingetId: '',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.3u.com/',
    description: 'Gerenciador completo para iOS (backup, flash, diagnóstico e transferência de arquivos).',
    silent: false,
    note: 'Download direto pelo site oficial (3u.com)'
  },

  // Design e Edição
  {
    id: 'canva',
    name: 'Canva Desktop',
    wingetId: 'Canva.Canva',
    category: 'Design & Edição',
    fallbackUrl: 'https://www.canva.com/download/windows/',
    description: 'Plataforma de design gráfico para posts, apresentações e materiais visuais.',
    silent: true
  },
  {
    id: 'artcraft',
    name: 'ArtCraft Launcher',
    wingetId: 'ArtCraft.ArtCraft',
    category: 'Design & Edição',
    fallbackUrl: 'https://getartcraft.com/',
    description: 'Suíte criativa e launcher oficial dos aplicativos ArtCraft.',
    silent: true
  },
  {
    id: 'affinity',
    name: 'Affinity (by Canva)',
    wingetId: 'Canva.Affinity',
    category: 'Design & Edição',
    fallbackUrl: 'ms-windows-store://pdp/?productid=9NM6CSZRK8JM',
    description: 'Suite profissional de design gráfico e edição vetorial.',
    silent: false,
    note: 'Requer login na Microsoft Store'
  },
  {
    id: 'figma',
    name: 'Figma Desktop',
    wingetId: 'Figma.Figma',
    category: 'Design & Edição',
    fallbackUrl: 'https://www.figma.com/downloads/',
    description: 'Ferramenta colaborativa de UI/UX Design e prototipagem.',
    silent: true
  },
  {
    id: 'photoshop',
    name: 'Adobe Photoshop',
    wingetId: 'XPFD4T9N395QN6',
    category: 'Design & Edição',
    fallbackUrl: 'https://www.adobe.com/br/products/photoshop.html',
    description: 'Software padrão da indústria para edição e tratamento de imagens.',
    silent: false,
    note: 'Via Microsoft Store / Creative Cloud'
  },
  {
    id: 'capcut',
    name: 'CapCut Desktop',
    wingetId: 'ByteDance.CapCut',
    category: 'Design & Edição',
    fallbackUrl: 'https://www.capcut.com/',
    description: 'Editor de vídeo moderno, prático e cheio de efeitos.',
    silent: true
  },

  // Jogos
  {
    id: 'steam',
    name: 'Steam',
    wingetId: 'Valve.Steam',
    category: 'Jogos',
    fallbackUrl: 'https://store.steampowered.com/about/',
    description: 'Maior plataforma de distribuição digital de jogos para PC.',
    silent: true
  },
  {
    id: 'epicgames',
    name: 'Epic Games Launcher',
    wingetId: 'EpicGames.EpicGamesLauncher',
    category: 'Jogos',
    fallbackUrl: 'https://store.epicgames.com/',
    description: 'Launcher oficial da Epic Games e Unreal Engine.',
    silent: true
  },
  {
    id: 'ubisoft_connect',
    name: 'Ubisoft Connect',
    wingetId: 'Ubisoft.Connect',
    category: 'Jogos',
    fallbackUrl: 'https://www.ubisoft.com/pt-br/ubisoft-connect',
    description: 'Launcher oficial dos jogos da Ubisoft para PC.',
    silent: true
  },
  {
    id: 'hydra',
    name: 'Hydra Launcher',
    wingetId: 'HydraLauncher.Hydra',
    category: 'Jogos',
    fallbackUrl: 'https://hydralauncher.gg/',
    description: 'Launcher de jogos open-source com suporte a fontes personalizadas.',
    silent: true
  },

  // --- Repositório Adicional (Ninite) ---

  // Navegadores & Comunicação (Adicionais)
  {
    id: 'firefox',
    name: 'Mozilla Firefox',
    wingetId: 'Mozilla.Firefox',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://www.mozilla.org/pt-BR/firefox/new/',
    description: 'Navegador web rápido, personalizável e focado em privacidade.',
    silent: true
  },
  {
    id: 'edge',
    name: 'Microsoft Edge',
    wingetId: 'Microsoft.Edge',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://www.microsoft.com/pt-br/edge',
    description: 'Navegador oficial da Microsoft baseado em Chromium.',
    silent: true
  },
  {
    id: 'opera',
    name: 'Opera',
    wingetId: 'Opera.Opera',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://www.opera.com/pt-br/download',
    description: 'Navegador com VPN gratuita integrada, bloqueador de anúncios e barra lateral.',
    silent: true
  },
  {
    id: 'vivaldi',
    name: 'Vivaldi',
    wingetId: 'Vivaldi.Vivaldi',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://vivaldi.com/download/',
    description: 'Navegador altamente personalizável para usuários avançados.',
    silent: true
  },
  {
    id: 'zoom',
    name: 'Zoom Workplace',
    wingetId: 'Zoom.Zoom',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://zoom.us/download',
    description: 'Plataforma de videoconferências, reuniões e colaboração.',
    silent: true
  },
  {
    id: 'teams',
    name: 'Microsoft Teams',
    wingetId: 'Microsoft.Teams',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://www.microsoft.com/pt-br/microsoft-teams/download-app',
    description: 'Comunicação corporativa, chat e videoconferências da Microsoft.',
    silent: true
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp Desktop',
    wingetId: '9NKSQGP7F2NH',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://www.whatsapp.com/download',
    description: 'Aplicativo oficial do WhatsApp para Windows (via Microsoft Store).',
    silent: true
  },
  {
    id: 'thunderbird',
    name: 'Mozilla Thunderbird',
    wingetId: 'Mozilla.Thunderbird',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://www.thunderbird.net/pt-BR/',
    description: 'Cliente de e-mail, calendário e RSS gratuito e open-source.',
    silent: true
  },
  {
    id: 'slack',
    name: 'Slack',
    wingetId: 'SlackTechnologies.Slack',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://slack.com/downloads/windows',
    description: 'Mensageiro e hub de colaboração para equipes.',
    silent: true
  },
  {
    id: 'pidgin',
    name: 'Pidgin',
    wingetId: 'Pidgin.Pidgin',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://pidgin.im/install/',
    description: 'Mensageiro multiprotocolo leve e de código aberto.',
    silent: true
  },
  {
    id: 'trillian',
    name: 'Trillian',
    wingetId: 'CeruleanStudios.Trillian',
    category: 'Navegadores & Comunicação',
    fallbackUrl: 'https://www.trillian.im/download/',
    description: 'Cliente de mensagens instantâneas multiplataforma.',
    silent: true
  },

  // Desenvolvimento (Adicionais)
  {
    id: 'python_arm64',
    name: 'Python 3 (ARM64)',
    wingetId: 'Python.Python.3.13',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://www.python.org/downloads/',
    description: 'Versão ARM64 / alternativa do Python 3.',
    silent: true
  },
  {
    id: 'nodejs_22',
    name: 'Node.js 22',
    wingetId: 'OpenJS.NodeJS.22',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://nodejs.org/',
    description: 'Runtime JavaScript Node.js v22.',
    silent: true
  },
  {
    id: 'nodejs_24',
    name: 'Node.js 24',
    wingetId: 'OpenJS.NodeJS.24',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://nodejs.org/',
    description: 'Runtime JavaScript Node.js v24.',
    silent: true
  },
  {
    id: 'nodejs_lts',
    name: 'Node.js 26 (LTS)',
    wingetId: 'OpenJS.NodeJS.LTS',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://nodejs.org/',
    description: 'Versão LTS atual do Node.js.',
    silent: true
  },
  {
    id: 'filezilla',
    name: 'FileZilla Client',
    wingetId: '',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://filezilla-project.org/download.php?type=client',
    description: 'Cliente FTP, FTPS e SFTP gratuito e popular.',
    silent: false,
    note: 'Download direto pelo site oficial'
  },
  {
    id: 'notepadpp',
    name: 'Notepad++',
    wingetId: 'Notepad++.Notepad++',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://notepad-plus-plus.org/downloads/',
    description: 'Editor de texto e código-fonte leve e rápido para Windows.',
    silent: true
  },
  {
    id: 'sublime_text',
    name: 'Sublime Text 4',
    wingetId: 'SublimeHQ.SublimeText.4',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://www.sublimetext.com/download',
    description: 'Editor de texto sofisticado para código, marcação e prosa.',
    silent: true
  },
  {
    id: 'winscp',
    name: 'WinSCP',
    wingetId: 'WinSCP.WinSCP',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://winscp.net/eng/download.php',
    description: 'Cliente SFTP, FTP, WebDAV e SCP gráfico para Windows.',
    silent: true
  },
  {
    id: 'putty',
    name: 'PuTTY',
    wingetId: 'PuTTY.PuTTY',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://www.putty.org/',
    description: 'Cliente SSH, Telnet e serial leve para Windows.',
    silent: true
  },
  {
    id: 'winmerge',
    name: 'WinMerge',
    wingetId: 'WinMerge.WinMerge',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://winmerge.org/downloads/',
    description: 'Ferramenta visual de comparação e mesclagem (diff/merge) de arquivos e pastas.',
    silent: true
  },
  {
    id: 'eclipse_ide',
    name: 'Eclipse IDE',
    wingetId: 'EclipseFoundation.Eclipse.Committers',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://www.eclipse.org/downloads/',
    description: 'Ambiente de desenvolvimento integrado (IDE) para Java e múltiplas linguagens.',
    silent: true
  },
  {
    id: 'cursor',
    name: 'Cursor',
    wingetId: 'Anysphere.Cursor',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://www.cursor.com/',
    description: 'Editor de código com inteligência artificial integrada.',
    silent: true
  },
  {
    id: 'r_lang',
    name: 'R for Windows',
    wingetId: 'RProject.R',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://cran.r-project.org/bin/windows/base/',
    description: 'Linguagem e ambiente para computação estatística e gráficos.',
    silent: true
  },
  {
    id: 'arduino_ide',
    name: 'Arduino IDE 2',
    wingetId: 'ArduinoSA.IDE.stable',
    category: 'Desenvolvimento',
    fallbackUrl: 'https://www.arduino.cc/en/software',
    description: 'IDE oficial moderna para programação de placas Arduino.',
    silent: true
  },

  // Runtimes (.NET / Java / VC++)
  {
    id: 'dotnet_481',
    name: '.NET Framework 4.8.1 Dev Pack',
    wingetId: 'Microsoft.DotNet.Framework.DeveloperPack_4',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://dotnet.microsoft.com/download/dotnet-framework/net481',
    description: 'Pacote .NET Framework 4.8.1 da Microsoft.',
    silent: true
  },
  {
    id: 'dotnet_desktop_8',
    name: '.NET Desktop Runtime 8',
    wingetId: 'Microsoft.DotNet.DesktopRuntime.8',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://dotnet.microsoft.com/download/dotnet/8.0',
    description: 'Runtime para aplicações desktop em .NET 8 (LTS).',
    silent: true
  },
  {
    id: 'dotnet_desktop_9',
    name: '.NET Desktop Runtime 9',
    wingetId: 'Microsoft.DotNet.DesktopRuntime.9',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://dotnet.microsoft.com/download/dotnet/9.0',
    description: 'Runtime para aplicações desktop em .NET 9.',
    silent: true
  },
  {
    id: 'dotnet_desktop_10',
    name: '.NET Desktop Runtime 10',
    wingetId: 'Microsoft.DotNet.DesktopRuntime.10',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://dotnet.microsoft.com/download/dotnet/10.0',
    description: 'Runtime para aplicações desktop em .NET 10.',
    silent: true
  },
  {
    id: 'aspnet_8',
    name: 'ASP.NET Core Runtime 8',
    wingetId: 'Microsoft.DotNet.AspNetCore.8',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://dotnet.microsoft.com/download/dotnet/8.0',
    description: 'Runtime ASP.NET Core 8 para aplicações web.',
    silent: true
  },
  {
    id: 'aspnet_9',
    name: 'ASP.NET Core Runtime 9',
    wingetId: 'Microsoft.DotNet.AspNetCore.9',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://dotnet.microsoft.com/download/dotnet/9.0',
    description: 'Runtime ASP.NET Core 9 para aplicações web.',
    silent: true
  },
  {
    id: 'aspnet_10',
    name: 'ASP.NET Core Runtime 10',
    wingetId: 'Microsoft.DotNet.AspNetCore.10',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://dotnet.microsoft.com/download/dotnet/10.0',
    description: 'Runtime ASP.NET Core 10 para aplicações web.',
    silent: true
  },
  {
    id: 'vsto_runtime',
    name: 'VSTO Runtime',
    wingetId: '',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://www.microsoft.com/en-us/download/details.aspx?id=105522',
    description: 'Visual Studio Tools for Office Runtime para suplementos do Office.',
    silent: false,
    note: 'Download direto pela Microsoft'
  },
  {
    id: 'edge_webview2',
    name: 'Microsoft Edge WebView2',
    wingetId: 'Microsoft.EdgeWebView2Runtime',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://developer.microsoft.com/en-us/microsoft-edge/webview2/',
    description: 'Runtime WebView2 exigido por diversos aplicativos modernos do Windows.',
    silent: true
  },
  {
    id: 'temurin_8_jre',
    name: 'Java (AdoptOpenJDK/Temurin) JRE 8',
    wingetId: 'EclipseAdoptium.Temurin.8.JRE',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://adoptium.net/',
    description: 'Eclipse Temurin JRE 8 open-source.',
    silent: true
  },
  {
    id: 'temurin_11_jre',
    name: 'Java (AdoptOpenJDK/Temurin) JRE 11',
    wingetId: 'EclipseAdoptium.Temurin.11.JRE',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://adoptium.net/',
    description: 'Eclipse Temurin JRE 11 (LTS) open-source.',
    silent: true
  },
  {
    id: 'temurin_17_jre',
    name: 'Java (AdoptOpenJDK/Temurin) JRE 17',
    wingetId: 'EclipseAdoptium.Temurin.17.JRE',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://adoptium.net/',
    description: 'Eclipse Temurin JRE 17 (LTS) open-source.',
    silent: true
  },
  {
    id: 'temurin_21_jre',
    name: 'Java (AdoptOpenJDK/Temurin) JRE 21',
    wingetId: 'EclipseAdoptium.Temurin.21.JRE',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://adoptium.net/',
    description: 'Eclipse Temurin JRE 21 (LTS) open-source.',
    silent: true
  },
  {
    id: 'temurin_25_jre',
    name: 'Java (AdoptOpenJDK/Temurin) JRE 25',
    wingetId: 'EclipseAdoptium.Temurin.25.JRE',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://adoptium.net/',
    description: 'Eclipse Temurin JRE 25 open-source.',
    silent: true
  },
  {
    id: 'temurin_8_jdk',
    name: 'JDK (AdoptOpenJDK/Temurin) 8',
    wingetId: 'EclipseAdoptium.Temurin.8.JDK',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://adoptium.net/',
    description: 'Kit de desenvolvimento Java (JDK 8) Eclipse Temurin.',
    silent: true
  },
  {
    id: 'temurin_11_jdk',
    name: 'JDK (AdoptOpenJDK/Temurin) 11',
    wingetId: 'EclipseAdoptium.Temurin.11.JDK',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://adoptium.net/',
    description: 'Kit de desenvolvimento Java (JDK 11 LTS) Eclipse Temurin.',
    silent: true
  },
  {
    id: 'temurin_17_jdk',
    name: 'JDK (AdoptOpenJDK/Temurin) 17',
    wingetId: 'EclipseAdoptium.Temurin.17.JDK',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://adoptium.net/',
    description: 'Kit de desenvolvimento Java (JDK 17 LTS) Eclipse Temurin.',
    silent: true
  },
  {
    id: 'temurin_21_jdk',
    name: 'JDK (AdoptOpenJDK/Temurin) 21',
    wingetId: 'EclipseAdoptium.Temurin.21.JDK',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://adoptium.net/',
    description: 'Kit de desenvolvimento Java (JDK 21 LTS) Eclipse Temurin.',
    silent: true
  },
  {
    id: 'temurin_25_jdk',
    name: 'JDK (AdoptOpenJDK/Temurin) 25',
    wingetId: 'EclipseAdoptium.Temurin.25.JDK',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://adoptium.net/',
    description: 'Kit de desenvolvimento Java (JDK 25) Eclipse Temurin.',
    silent: true
  },
  {
    id: 'corretto_8_jre',
    name: 'JRE (Amazon Corretto) 8',
    wingetId: 'Amazon.Corretto.8.JRE',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://aws.amazon.com/corretto/',
    description: 'Amazon Corretto JRE 8.',
    silent: true
  },
  {
    id: 'corretto_8_jdk',
    name: 'JDK (Amazon Corretto) 8',
    wingetId: 'Amazon.Corretto.8.JDK',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://aws.amazon.com/corretto/',
    description: 'Amazon Corretto JDK 8.',
    silent: true
  },
  {
    id: 'corretto_11_jdk',
    name: 'JDK (Amazon Corretto) 11',
    wingetId: 'Amazon.Corretto.11.JDK',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://aws.amazon.com/corretto/',
    description: 'Amazon Corretto JDK 11.',
    silent: true
  },
  {
    id: 'corretto_17_jdk',
    name: 'JDK (Amazon Corretto) 17',
    wingetId: 'Amazon.Corretto.17.JDK',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://aws.amazon.com/corretto/',
    description: 'Amazon Corretto JDK 17.',
    silent: true
  },
  {
    id: 'corretto_21_jdk',
    name: 'JDK (Amazon Corretto) 21',
    wingetId: 'Amazon.Corretto.21.JDK',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://aws.amazon.com/corretto/',
    description: 'Amazon Corretto JDK 21.',
    silent: true
  },
  {
    id: 'corretto_25_jdk',
    name: 'JDK (Amazon Corretto) 25',
    wingetId: 'Amazon.Corretto.25.JDK',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://aws.amazon.com/corretto/',
    description: 'Amazon Corretto JDK 25.',
    silent: true
  },
  {
    id: 'vcredist_2015_x64',
    name: 'VC++ Redist x64 2015-2022+',
    wingetId: 'Microsoft.VCRedist.2015+.x64',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist',
    description: 'Pacote redistribuível Visual C++ 2015-2022+ (64 bits).',
    silent: true
  },
  {
    id: 'vcredist_2015_x86',
    name: 'VC++ Redist x86 2015-2022+',
    wingetId: 'Microsoft.VCRedist.2015+.x86',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist',
    description: 'Pacote redistribuível Visual C++ 2015-2022+ (32 bits).',
    silent: true
  },
  {
    id: 'vcredist_2015_arm64',
    name: 'VC++ Redist ARM64 2015-2022+',
    wingetId: 'Microsoft.VCRedist.2015+.arm64',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist',
    description: 'Pacote redistribuível Visual C++ 2015-2022+ (ARM64).',
    silent: true
  },
  {
    id: 'vcredist_2013_x64',
    name: 'VC++ Redist x64 2013',
    wingetId: 'Microsoft.VCRedist.2013.x64',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist',
    description: 'Pacote redistribuível Visual C++ 2013 (64 bits).',
    silent: true
  },
  {
    id: 'vcredist_2013_x86',
    name: 'VC++ Redist x86 2013',
    wingetId: 'Microsoft.VCRedist.2013.x86',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist',
    description: 'Pacote redistribuível Visual C++ 2013 (32 bits).',
    silent: true
  },
  {
    id: 'vcredist_2012_x64',
    name: 'VC++ Redist x64 2012',
    wingetId: 'Microsoft.VCRedist.2012.x64',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist',
    description: 'Pacote redistribuível Visual C++ 2012 (64 bits).',
    silent: true
  },
  {
    id: 'vcredist_2012_x86',
    name: 'VC++ Redist x86 2012',
    wingetId: 'Microsoft.VCRedist.2012.x86',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist',
    description: 'Pacote redistribuível Visual C++ 2012 (32 bits).',
    silent: true
  },
  {
    id: 'vcredist_2010_x64',
    name: 'VC++ Redist x64 2010',
    wingetId: 'Microsoft.VCRedist.2010.x64',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist',
    description: 'Pacote redistribuível Visual C++ 2010 (64 bits).',
    silent: true
  },
  {
    id: 'vcredist_2010_x86',
    name: 'VC++ Redist x86 2010',
    wingetId: 'Microsoft.VCRedist.2010.x86',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist',
    description: 'Pacote redistribuível Visual C++ 2010 (32 bits).',
    silent: true
  },
  {
    id: 'vcredist_2008_x64',
    name: 'VC++ Redist x64 2008',
    wingetId: 'Microsoft.VCRedist.2008.x64',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist',
    description: 'Pacote redistribuível Visual C++ 2008 (64 bits).',
    silent: true
  },
  {
    id: 'vcredist_2008_x86',
    name: 'VC++ Redist x86 2008',
    wingetId: 'Microsoft.VCRedist.2008.x86',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist',
    description: 'Pacote redistribuível Visual C++ 2008 (32 bits).',
    silent: true
  },
  {
    id: 'vcredist_2005_x64',
    name: 'VC++ Redist x64 2005',
    wingetId: 'Microsoft.VCRedist.2005.x64',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist',
    description: 'Pacote redistribuível Visual C++ 2005 (64 bits).',
    silent: true
  },
  {
    id: 'vcredist_2005_x86',
    name: 'VC++ Redist x86 2005',
    wingetId: 'Microsoft.VCRedist.2005.x86',
    category: 'Runtimes (.NET / Java / VC++)',
    fallbackUrl: 'https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist',
    description: 'Pacote redistribuível Visual C++ 2005 (32 bits).',
    silent: true
  },

  // Produtividade & Office (Adicionais: Documentos, Nuvem & Compactação)
  {
    id: 'foxit_reader',
    name: 'Foxit PDF Reader',
    wingetId: 'Foxit.FoxitReader',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.foxit.com/downloads/',
    description: 'Leitor de PDF rápido e completo com anotações.',
    silent: true
  },
  {
    id: 'libreoffice',
    name: 'LibreOffice',
    wingetId: 'TheDocumentFoundation.LibreOffice',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.libreoffice.org/download/download-libreoffice/',
    description: 'Suíte Office gratuita e open-source (Writer, Calc, Impress).',
    silent: true
  },
  {
    id: 'sumatrapdf',
    name: 'SumatraPDF',
    wingetId: 'SumatraPDF.SumatraPDF',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.sumatrapdfreader.org/download-free-pdf-viewer',
    description: 'Leitor ultraleve de PDF, EPUB, MOBI, CBZ e XPS.',
    silent: true
  },
  {
    id: 'cutepdf',
    name: 'CutePDF Writer',
    wingetId: 'AcroSoftware.CutePDFWriter',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.cutepdf.com/Products/CutePDF/writer.asp',
    description: 'Impressora virtual gratuita para criar arquivos PDF.',
    silent: true
  },
  {
    id: 'pdf24',
    name: 'PDF24 Creator',
    wingetId: 'geeksoftwareGmbH.PDF24Creator',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://tools.pdf24.org/pt/creator',
    description: 'Ferramenta completa offline para editar, unir, dividir e converter PDFs.',
    silent: true
  },
  {
    id: 'ghostscript',
    name: 'Ghostscript',
    wingetId: '',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.ghostscript.com/releases/gsdnld.html',
    description: 'Interpretador PostScript e PDF usado por ferramentas como CutePDF.',
    silent: false,
    note: 'Download direto pelo site oficial'
  },
  {
    id: 'openoffice',
    name: 'Apache OpenOffice',
    wingetId: 'Apache.OpenOffice',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.openoffice.org/download/',
    description: 'Suíte de produtividade open-source da Apache.',
    silent: true
  },
  {
    id: 'drawio',
    name: 'draw.io Desktop',
    wingetId: 'JGraph.Draw',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://github.com/jgraph/drawio-desktop/releases',
    description: 'Editor offline gratuito de diagramas, fluxogramas e arquitetura.',
    silent: true
  },
  {
    id: 'miktex',
    name: 'MiKTeX',
    wingetId: 'MiKTeX.MiKTeX',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://miktex.org/download',
    description: 'Distribuição moderna de TeX/LaTeX para Windows.',
    silent: true
  },
  {
    id: 'dropbox',
    name: 'Dropbox',
    wingetId: 'Dropbox.Dropbox',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.dropbox.com/downloading',
    description: 'Armazenamento e sincronização de arquivos na nuvem.',
    silent: true
  },
  {
    id: 'google_drive',
    name: 'Google Drive for Desktop',
    wingetId: 'Google.GoogleDrive',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.google.com/drive/download/',
    description: 'Sincronize e acesse arquivos do Google Drive direto no Explorador.',
    silent: true
  },
  {
    id: 'onedrive',
    name: 'Microsoft OneDrive',
    wingetId: 'Microsoft.OneDrive',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.microsoft.com/pt-br/microsoft-365/onedrive/download',
    description: 'Cliente oficial de nuvem da Microsoft.',
    silent: true
  },
  {
    id: 'sugarsync',
    name: 'SugarSync',
    wingetId: 'IPVanish.SugarSync',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www1.sugarsync.com/downloads/',
    description: 'Sincronização de pastas e backup na nuvem.',
    silent: true
  },
  {
    id: '7zip',
    name: '7-Zip',
    wingetId: '7zip.7zip',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://www.7-zip.org/download.html',
    description: 'Compactador de alta taxa de compressão gratuito e open-source.',
    silent: true
  },
  {
    id: 'peazip',
    name: 'PeaZip',
    wingetId: 'Giorgiotani.Peazip',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://peazip.github.io/',
    description: 'Gerenciador de arquivos compactados open-source com suporte a 200+ formatos.',
    silent: true
  },
  {
    id: 'evernote',
    name: 'Evernote',
    wingetId: 'Evernote.Evernote',
    category: 'Produtividade & Office',
    fallbackUrl: 'https://evernote.com/download',
    description: 'Organizador de notas, listas e documentos sincronizado.',
    silent: true
  },

  // Utilitários & Downloads (Adicionais)
  {
    id: 'wireshark',
    name: 'Wireshark',
    wingetId: 'WiresharkFoundation.Wireshark',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.wireshark.org/download.html',
    description: 'Analisador de protocolos e tráfego de rede líder de mercado.',
    silent: true
  },
  {
    id: 'powertoys',
    name: 'Microsoft PowerToys',
    wingetId: 'Microsoft.PowerToys',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://github.com/microsoft/PowerToys/releases',
    description: 'Conjunto de utilitários avançados da Microsoft para produtividade no Windows.',
    silent: true
  },
  {
    id: 'teamviewer',
    name: 'TeamViewer 15',
    wingetId: 'TeamViewer.TeamViewer',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.teamviewer.com/pt-br/download/windows/',
    description: 'Acesso e suporte remoto multiplataforma.',
    silent: true
  },
  {
    id: 'windows_app',
    name: 'Windows App',
    wingetId: 'Microsoft.WindowsApp',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://apps.microsoft.com/detail/9n1f85v9t8bn',
    description: 'Cliente oficial da Microsoft para área de trabalho remota e Windows 365.',
    silent: true
  },
  {
    id: 'imgburn',
    name: 'ImgBurn',
    wingetId: 'LIGHTNINGUK.ImgBurn',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.imgburn.com/index.php?act=download',
    description: 'Gravador leve de imagens ISO, CDs, DVDs e Blu-rays.',
    silent: true
  },
  {
    id: 'tightvnc',
    name: 'TightVNC',
    wingetId: 'GlavSoft.TightVNC',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.tightvnc.com/download.php',
    description: 'Software leve de controle remoto via protocolo VNC.',
    silent: true
  },
  {
    id: 'ultravnc',
    name: 'UltraVNC',
    wingetId: 'uvncbvba.UltraVNC',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://uvnc.com/downloads/ultravnc.html',
    description: 'Acesso remoto VNC com transferência de arquivos e criptografia.',
    silent: true
  },
  {
    id: 'rustdesk',
    name: 'RustDesk',
    wingetId: '',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://github.com/rustdesk/rustdesk/releases/latest',
    description: 'Acesso remoto open-source rápido e seguro (alternativa ao AnyDesk).',
    silent: false,
    note: 'Download direto do GitHub Releases'
  },
  {
    id: 'tailscale',
    name: 'Tailscale',
    wingetId: 'Tailscale.Tailscale',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://tailscale.com/download/windows',
    description: 'VPN Mesh zero-config baseada em WireGuard.',
    silent: true
  },
  {
    id: 'wireguard',
    name: 'WireGuard',
    wingetId: 'WireGuard.WireGuard',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.wireguard.com/install/',
    description: 'Cliente VPN moderno, rápido e criptografado.',
    silent: true
  },
  {
    id: 'zerotier',
    name: 'ZeroTier One',
    wingetId: 'ZeroTier.ZeroTierOne',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.zerotier.com/download/',
    description: 'Rede virtual P2P para conectar dispositivos em qualquer lugar.',
    silent: true
  },
  {
    id: 'teracopy',
    name: 'TeraCopy',
    wingetId: 'CodeSector.TeraCopy',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.codesector.com/teracopy',
    description: 'Acelerador de cópia e movimentação de arquivos com verificação de integridade.',
    silent: true
  },
  {
    id: 'cdburnerxp',
    name: 'CDBurnerXP',
    wingetId: '',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://cdburnerxp.se/en/download',
    description: 'Gravador gratuito de CDs, DVDs, Blu-Rays e imagens ISO.',
    silent: false,
    note: 'Download direto pelo site oficial'
  },
  {
    id: 'launchy',
    name: 'Launchy',
    wingetId: 'CodeJelly.Launchy',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.launchy.net/download.php',
    description: 'Lançador rápido de aplicativos por atalho de teclado.',
    silent: true
  },
  {
    id: 'windirstat',
    name: 'WinDirStat',
    wingetId: 'WinDirStat.WinDirStat',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://windirstat.net/download.html',
    description: 'Analisador visual de uso de espaço em disco.',
    silent: true
  },
  {
    id: 'wiztree',
    name: 'WizTree',
    wingetId: 'AntibodySoftware.WizTree',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://diskanalyzer.com/download',
    description: 'Analisador ultrarrápido de espaço em disco (lê a MFT do NTFS).',
    silent: true
  },
  {
    id: 'advanced_ip_scanner',
    name: 'Advanced IP Scanner',
    wingetId: 'Famatech.AdvancedIPScanner',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.advanced-ip-scanner.com/br/',
    description: 'Scanner rápido de rede local para descobrir IPs e dispositivos.',
    silent: true
  },
  {
    id: 'glary',
    name: 'Glary Utilities',
    wingetId: 'Glarysoft.GlaryUtilities',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.glarysoft.com/glary-utilities/',
    description: 'Suíte de manutenção, limpeza e utilitários para Windows.',
    silent: true
  },
  {
    id: 'infrarecorder',
    name: 'InfraRecorder',
    wingetId: 'ChristianKindahl.InfraRecorder',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://infrarecorder.org/',
    description: 'Gravador de mídias open-source leve para Windows.',
    silent: true
  },
  {
    id: 'openshell',
    name: 'Open-Shell',
    wingetId: 'Open-Shell.Open-Shell-Menu',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://github.com/Open-Shell/Open-Shell-Menu/releases',
    description: 'Restaura o Menu Iniciar clássico personalizável no Windows.',
    silent: true
  },
  {
    id: 'ccleaner',
    name: 'CCleaner',
    wingetId: 'Piriform.CCleaner',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.ccleaner.com/pt-br/ccleaner/download',
    description: 'Utilitário tradicional de limpeza de arquivos e registro.',
    silent: true
  },
  {
    id: 'virtualbox',
    name: 'Oracle VirtualBox',
    wingetId: 'Oracle.VirtualBox',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.virtualbox.org/wiki/Downloads',
    description: 'Virtualizador gratuito para rodar máquinas virtuais (Windows, Linux, etc.).',
    silent: true
  },
  {
    id: 'parsec',
    name: 'Parsec',
    wingetId: 'Parsec.Parsec',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://parsec.app/downloads',
    description: 'Streaming de desktop e jogos remoto com latência ultrabaixa.',
    silent: true
  },
  {
    id: 'balena_etcher',
    name: 'balenaEtcher',
    wingetId: 'Balena.Etcher',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://etcher.balena.io/',
    description: 'Gravador simples e seguro de imagens ISO/OS em pendrives e cartões SD.',
    silent: true
  },
  {
    id: 'everything',
    name: 'Everything',
    wingetId: 'voidtools.Everything',
    category: 'Utilitários & Downloads',
    fallbackUrl: 'https://www.voidtools.com/downloads/',
    description: 'Busca instantânea de arquivos e pastas no Windows.',
    silent: true
  },

  // Segurança & Senhas
  {
    id: 'malwarebytes',
    name: 'Malwarebytes',
    wingetId: 'Malwarebytes.Malwarebytes',
    category: 'Segurança & Senhas',
    fallbackUrl: 'https://www.malwarebytes.com/mwb-download',
    description: 'Antimalware e remoção de ameaças avançadas.',
    silent: true
  },
  {
    id: 'avast',
    name: 'Avast Free Antivirus',
    wingetId: 'XPDNZJFNCR1B07',
    category: 'Segurança & Senhas',
    fallbackUrl: 'https://www.avast.com/pt-br/free-antivirus-download',
    description: 'Antivírus gratuito (via Microsoft Store).',
    silent: true
  },
  {
    id: 'avg',
    name: 'AVG AntiVirus Free',
    wingetId: 'XP8BX2DWV7TF50',
    category: 'Segurança & Senhas',
    fallbackUrl: 'https://www.avg.com/pt-br/free-antivirus-download',
    description: 'Proteção antivírus gratuita (via Microsoft Store).',
    silent: true
  },
  {
    id: 'spybot',
    name: 'Spybot 2 / Anti-Beacon',
    wingetId: 'SaferNetworking.SpybotAntiBeacon',
    category: 'Segurança & Senhas',
    fallbackUrl: 'https://www.safer-networking.org/products/spybot-free-edition/',
    description: 'Ferramenta de proteção contra spyware e bloqueio de telemetria.',
    silent: true
  },
  {
    id: 'avira',
    name: 'Avira Security',
    wingetId: 'XPFD23M0L795KD',
    category: 'Segurança & Senhas',
    fallbackUrl: 'https://www.avira.com/pt-br/free-antivirus-windows',
    description: 'Suíte de antivírus e privacidade (via Microsoft Store).',
    silent: true
  },
  {
    id: 'superantispyware',
    name: 'SUPERAntiSpyware',
    wingetId: 'SUPERAntiSpyware.SUPERAntiSpyware',
    category: 'Segurança & Senhas',
    fallbackUrl: 'https://www.superantispyware.com/free-edition.html',
    description: 'Scanner dedicado para remoção de spyware, adware e trojans.',
    silent: true
  },
  {
    id: 'keepass2',
    name: 'KeePass 2',
    wingetId: 'DominikReichl.KeePass',
    category: 'Segurança & Senhas',
    fallbackUrl: 'https://keepass.info/download.html',
    description: 'Gerenciador de senhas offline clássico e open-source.',
    silent: true
  },
  {
    id: 'keepassxc',
    name: 'KeePassXC',
    wingetId: 'KeePassXCTeam.KeePassXC',
    category: 'Segurança & Senhas',
    fallbackUrl: 'https://keepassxc.org/download/',
    description: 'Gerenciador de senhas moderno compatível com bancos KeePass.',
    silent: true
  },
  {
    id: '1password',
    name: '1Password',
    wingetId: 'AgileBits.1Password',
    category: 'Segurança & Senhas',
    fallbackUrl: 'https://1password.com/downloads/windows/',
    description: 'Gerenciador de senhas multiplataforma para uso pessoal e equipes.',
    silent: true
  },
  {
    id: 'bitwarden',
    name: 'Bitwarden',
    wingetId: 'Bitwarden.Bitwarden',
    category: 'Segurança & Senhas',
    fallbackUrl: 'https://bitwarden.com/download/',
    description: 'Gerenciador de senhas open-source com sincronização na nuvem.',
    silent: true
  },

  // Mídia & Codecs
  {
    id: 'itunes',
    name: 'iTunes',
    wingetId: 'Apple.iTunes',
    category: 'Mídia & Codecs',
    fallbackUrl: 'https://www.apple.com/br/itunes/',
    description: 'Player de mídia e gerenciador oficial da Apple para iPhone/iPad.',
    silent: true
  },
  {
    id: 'aimp',
    name: 'AIMP',
    wingetId: 'AIMP.AIMP',
    category: 'Mídia & Codecs',
    fallbackUrl: 'https://www.aimp.ru/?do=download',
    description: 'Reprodutor de áudio leve com equalizador de alta qualidade.',
    silent: true
  },
  {
    id: 'foobar2000',
    name: 'foobar2000',
    wingetId: 'PeterPawlowski.foobar2000',
    category: 'Mídia & Codecs',
    fallbackUrl: 'https://www.foobar2000.org/download',
    description: 'Player de áudio avançado e modular para audiófilos.',
    silent: true
  },
  {
    id: 'winamp',
    name: 'Winamp',
    wingetId: 'Winamp.Winamp',
    category: 'Mídia & Codecs',
    fallbackUrl: 'https://www.winamp.com/downloads/',
    description: 'Clássico reprodutor de áudio MP3 e streams.',
    silent: true
  },
  {
    id: 'musicbee',
    name: 'MusicBee',
    wingetId: '9P4CLT2RJ1RS',
    category: 'Mídia & Codecs',
    fallbackUrl: 'https://getmusicbee.com/downloads/',
    description: 'Gerenciador e player de grandes coleções de música (via Microsoft Store).',
    silent: true
  },
  {
    id: 'audacity',
    name: 'Audacity',
    wingetId: 'Audacity.Audacity',
    category: 'Mídia & Codecs',
    fallbackUrl: 'https://www.audacityteam.org/download/',
    description: 'Editor e gravador de áudio multipista gratuito e open-source.',
    silent: true
  },
  {
    id: 'klite_codecs',
    name: 'K-Lite Codec Pack (Full)',
    wingetId: 'CodecGuide.K-LiteCodecPack.Full',
    category: 'Mídia & Codecs',
    fallbackUrl: 'https://codecguide.com/download_kl.htm',
    description: 'Pacote completo de codecs de áudio e vídeo + MPC-HC.',
    silent: true
  },
  {
    id: 'lav_filters',
    name: 'LAV Filters',
    wingetId: 'Nevcairiel.LAVFilters',
    category: 'Mídia & Codecs',
    fallbackUrl: 'https://github.com/Nevcairiel/LAVFilters/releases',
    description: 'Decodificadores DirectShow de áudio e vídeo baseados em FFmpeg.',
    silent: true
  },
  {
    id: 'cccp',
    name: 'CCCP (Combined Community Codec Pack)',
    wingetId: '',
    category: 'Mídia & Codecs',
    fallbackUrl: 'http://www.cccp-project.net/',
    description: 'Pacote leve de codecs focado em reprodução de vídeo.',
    silent: false,
    note: 'Download direto pelo site oficial'
  },
  {
    id: 'mediamonkey',
    name: 'MediaMonkey',
    wingetId: 'VentisMedia.MediaMonkey.2024',
    category: 'Mídia & Codecs',
    fallbackUrl: 'https://www.mediamonkey.com/download/',
    description: 'Organizador e reprodutor completo de bibliotecas de música e vídeo.',
    silent: true
  },
  {
    id: 'handbrake',
    name: 'HandBrake',
    wingetId: 'HandBrake.HandBrake',
    category: 'Mídia & Codecs',
    fallbackUrl: 'https://handbrake.fr/downloads.php',
    description: 'Transcodificador e compressor de vídeos open-source.',
    silent: true
  },
  {
    id: 'obs_studio',
    name: 'OBS Studio',
    wingetId: 'OBSProject.OBSStudio',
    category: 'Mídia & Codecs',
    fallbackUrl: 'https://obsproject.com/pt-br/download',
    description: 'Software padrão para gravação de tela e transmissões ao vivo.',
    silent: true
  },
  {
    id: 'shotcut',
    name: 'Shotcut',
    wingetId: 'Meltytech.Shotcut',
    category: 'Mídia & Codecs',
    fallbackUrl: 'https://shotcut.org/download/',
    description: 'Editor de vídeo gratuito, multiplataforma e de código aberto.',
    silent: true
  },

  // Design & Edição (Adicionais: Imagem & Captura)
  {
    id: 'krita',
    name: 'Krita',
    wingetId: 'KDE.Krita',
    category: 'Design & Edição',
    fallbackUrl: 'https://krita.org/pt-br/download/',
    description: 'Software profissional open-source de pintura digital e ilustração.',
    silent: true
  },
  {
    id: 'blender',
    name: 'Blender',
    wingetId: 'BlenderFoundation.Blender',
    category: 'Design & Edição',
    fallbackUrl: 'https://www.blender.org/download/',
    description: 'Suíte completa de modelagem 3D, animação, renderização e VFX.',
    silent: true
  },
  {
    id: 'paintnet',
    name: 'Paint.NET',
    wingetId: 'dotPDN.PaintDotNet',
    category: 'Design & Edição',
    fallbackUrl: 'https://www.getpaint.net/download.html',
    description: 'Editor de imagens rápido e intuitivo com suporte a camadas.',
    silent: true
  },
  {
    id: 'gimp',
    name: 'GIMP',
    wingetId: 'GIMP.GIMP',
    category: 'Design & Edição',
    fallbackUrl: 'https://www.gimp.org/downloads/',
    description: 'Editor de imagens gratuito e open-source altamente extensível.',
    silent: true
  },
  {
    id: 'irfanview',
    name: 'IrfanView',
    wingetId: 'IrfanSkiljan.IrfanView',
    category: 'Design & Edição',
    fallbackUrl: 'https://www.irfanview.com/',
    description: 'Visualizador e conversor de imagens ultrarrápido.',
    silent: true
  },
  {
    id: 'xnview',
    name: 'XnView MP',
    wingetId: 'XnSoft.XnViewMP',
    category: 'Design & Edição',
    fallbackUrl: 'https://www.xnview.com/en/xnviewmp/',
    description: 'Visualizador, organizador e conversor em lote de imagens.',
    silent: true
  },
  {
    id: 'inkscape',
    name: 'Inkscape',
    wingetId: 'Inkscape.Inkscape',
    category: 'Design & Edição',
    fallbackUrl: 'https://inkscape.org/pt-br/release/',
    description: 'Editor profissional gratuito de gráficos vetoriais (SVG).',
    silent: true
  },
  {
    id: 'faststone',
    name: 'FastStone Image Viewer',
    wingetId: 'FastStone.Viewer',
    category: 'Design & Edição',
    fallbackUrl: 'https://www.faststone.org/FSViewerDownload.htm',
    description: 'Visualizador, navegador e editor rápido de imagens.',
    silent: true
  },
  {
    id: 'greenshot',
    name: 'Greenshot',
    wingetId: 'Greenshot.Greenshot',
    category: 'Design & Edição',
    fallbackUrl: 'https://getgreenshot.org/downloads/',
    description: 'Ferramenta leve de captura de tela com editor integrado.',
    silent: true
  },
  {
    id: 'sharex',
    name: 'ShareX',
    wingetId: 'ShareX.ShareX',
    category: 'Design & Edição',
    fallbackUrl: 'https://getsharex.com/',
    description: 'Captura de tela, gravação em GIF/vídeo e compartilhamento avançado.',
    silent: true
  },

  // Impressão 3D
  {
    id: 'bambu_studio',
    name: 'Bambu Studio',
    wingetId: 'Bambulab.Bambustudio',
    category: 'Impressão 3D',
    fallbackUrl: 'https://bambulab.com/en/download/studio',
    description: 'Fatiador (slicer) oficial para impressoras 3D Bambu Lab.',
    silent: true
  },
  {
    id: 'ultimaker_cura',
    name: 'UltiMaker Cura',
    wingetId: 'Ultimaker.Cura',
    category: 'Impressão 3D',
    fallbackUrl: 'https://ultimaker.com/software/ultimaker-cura/',
    description: 'Fatiador open-source popular compatível com diversas impressoras 3D.',
    silent: true
  },
  {
    id: 'freecad',
    name: 'FreeCAD',
    wingetId: 'FreeCAD.FreeCAD',
    category: 'Impressão 3D',
    fallbackUrl: 'https://www.freecad.org/downloads.php',
    description: 'Modelador CAD paramétrico 3D gratuito e open-source.',
    silent: true
  },
  {
    id: 'prusaslicer',
    name: 'PrusaSlicer',
    wingetId: 'Prusa3D.PrusaSlicer',
    category: 'Impressão 3D',
    fallbackUrl: 'https://www.prusa3d.com/page/prusaslicer_424/',
    description: 'Fatiador avançado e open-source mantido pela Prusa Research.',
    silent: true
  },

  // IA & Outros
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    wingetId: 'OpenAI.ChatGPT',
    category: 'IA & Outros',
    fallbackUrl: 'https://openai.com/chatgpt/download/',
    description: 'Aplicativo oficial do ChatGPT para Windows.',
    silent: true
  },
  {
    id: 'claude',
    name: 'Claude',
    wingetId: 'Anthropic.Claude',
    category: 'IA & Outros',
    fallbackUrl: 'https://claude.ai/download',
    description: 'Aplicativo desktop oficial da Anthropic para o Claude.',
    silent: true
  },
  {
    id: 'grammarly',
    name: 'Grammarly for Windows',
    wingetId: 'Grammarly.Grammarly',
    category: 'IA & Outros',
    fallbackUrl: 'https://www.grammarly.com/desktop/windows',
    description: 'Assistente de escrita, gramática e clareza em inglês.',
    silent: true
  },
  {
    id: 'google_earth',
    name: 'Google Earth Pro',
    wingetId: 'Google.EarthPro',
    category: 'IA & Outros',
    fallbackUrl: 'https://www.google.com/earth/about/versions/#earth-pro',
    description: 'Globo virtual 3D com imagens de satélite e mapas detalhados.',
    silent: true
  },
  {
    id: 'nvda',
    name: 'NV Access (NVDA)',
    wingetId: 'NVAccess.NVDA',
    category: 'IA & Outros',
    fallbackUrl: 'https://www.nvaccess.org/download/',
    description: 'Leitor de tela gratuito e open-source para acessibilidade no Windows.',
    silent: true
  }
];

export interface AppBundlePreset {
  id: string;
  name: string;
  tag: string;
  description: string;
  appIds: string[];
}

export const APP_BUNDLES: AppBundlePreset[] = [
  {
    id: 'basico',
    name: 'Essenciais & Pós-Formatação',
    tag: 'Essenciais',
    description: 'Tudo para PC recém-formatado: navegadores, compactadores, PDF, codecs, utilitários e todos os runtimes.',
    appIds: [
      'chrome',
      'brave',
      'winrar',
      '7zip',
      'vlc',
      'klite_codecs',
      'foxit_reader',
      'sumatrapdf',
      'vcredist_2015_x64',
      'vcredist_2015_x86',
      'vcredist_2013_x64',
      'vcredist_2013_x86',
      'dotnet_desktop_8',
      'dotnet_481',
      'edge_webview2',
      'powertoys',
      'everything',
      'greenshot',
      'qbittorrent',
      'revo',
      'bitwarden',
      'whatsapp'
    ]
  },
  {
    id: 'seguranca_rede',
    name: 'Segurança, Rede & Diagnóstico',
    tag: 'Segurança',
    description: 'Antimalware, cofre de senhas, VPNs, acesso remoto, análise de rede, espaço em disco e manutenção.',
    appIds: [
      'malwarebytes',
      'bitwarden',
      'keepassxc',
      'tailscale',
      'wireguard',
      'anydesk',
      'rustdesk',
      'advanced_ip_scanner',
      'wireshark',
      'wiztree',
      'revo',
      'glary'
    ]
  },
  {
    id: 'gamer',
    name: 'Gamer Completo',
    tag: 'Jogos',
    description: 'Brave, Opera GX, launchers principais, Discord, OBS Studio, Spotify, Parsec e runtimes C++ / .NET para jogos.',
    appIds: [
      'brave',
      'operagx',
      'steam',
      'epicgames',
      'ubisoft_connect',
      'discord',
      'obs_studio',
      'spotify',
      'parsec',
      '7zip',
      'vcredist_2015_x64',
      'vcredist_2015_x86',
      'vcredist_2013_x64',
      'vcredist_2013_x86',
      'dotnet_desktop_8',
      'dotnet_481',
      'edge_webview2'
    ]
  },
  {
    id: 'dev',
    name: 'Desenvolvedor Pro',
    tag: 'Dev',
    description: 'Git, GitHub Desktop, VS Code, Cursor, Node.js LTS, Python 3, Docker, WinSCP, PuTTY, WinMerge e runtimes .NET.',
    appIds: [
      'git',
      'github_desktop',
      'vscode',
      'cursor',
      'nodejs_lts',
      'python3',
      'docker',
      'notepadpp',
      'winscp',
      'putty',
      'winmerge',
      'powertoys',
      '7zip',
      'dotnet_desktop_8',
      'dotnet_desktop_9'
    ]
  },
  {
    id: 'office',
    name: 'Escritório & Produtividade',
    tag: 'Trabalho',
    description: 'Suíte Office, PDF, nuvem, e-mail, acesso remoto, comunicação e ferramentas essenciais de produtividade.',
    appIds: [
      'libreoffice',
      'foxit_reader',
      'pdf24',
      'sumatrapdf',
      '7zip',
      'google_drive',
      'onedrive',
      'zoom',
      'teams',
      'whatsapp',
      'thunderbird',
      'anydesk',
      'greenshot',
      'bitwarden'
    ]
  },
  {
    id: 'midia',
    name: 'Criador, Design & Mídia',
    tag: 'Criação',
    description: 'Gravação, edição de vídeo/áudio, imagem vetorial/raster, modelagem 3D e pacote completo de codecs.',
    appIds: [
      'obs_studio',
      'audacity',
      'handbrake',
      'shotcut',
      'vlc',
      'klite_codecs',
      'spotify',
      'gimp',
      'inkscape',
      'paintnet',
      'krita',
      'sharex',
      'blender',
      'irfanview'
    ]
  }
];
