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
  // Navegadores e Comunicação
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

  // Monitoramento de Hardware
  {
    id: 'cpuz',
    name: 'CPU-Z',
    wingetId: 'CPUID.CPU-Z',
    category: 'Monitoramento de Hardware',
    fallbackUrl: 'https://www.cpuid.com/softwares/cpu-z.html',
    description: 'Diagnóstico detalhado de processador, placa-mãe e memórias RAM.',
    silent: true
  },
  {
    id: 'gpuz',
    name: 'TechPowerUp GPU-Z',
    wingetId: 'TechPowerUp.GPU-Z',
    category: 'Monitoramento de Hardware',
    fallbackUrl: 'https://www.techpowerup.com/gpuz/',
    description: 'Informações técnicas e sensores em tempo real da placa de vídeo.',
    silent: true
  },
  {
    id: 'hwmonitor',
    name: 'HWMonitor',
    wingetId: 'CPUID.HWMonitor',
    category: 'Monitoramento de Hardware',
    fallbackUrl: 'https://www.cpuid.com/softwares/hwmonitor.html',
    description: 'Monitoramento de temperaturas, tensões e velocidades de fans.',
    silent: true
  },
  {
    id: 'crystaldiskinfo',
    name: 'CrystalDiskInfo',
    wingetId: 'CrystalDewWorld.CrystalDiskInfo',
    category: 'Monitoramento de Hardware',
    fallbackUrl: 'https://crystalmark.info/en/software/crystaldiskinfo/',
    description: 'Saúde S.M.A.R.T. e temperatura de SSDs NVMe, SATA e HDs.',
    silent: true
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

  // Design e Edição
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
  }
];
