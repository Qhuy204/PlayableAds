Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'batch\.py|mix-sync\.mjs|_bst-shard' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; "killed $($_.ProcessId)" }
Start-Sleep 2
Get-ChildItem D:\PlayableAds\playables -Directory -Filter '_bst-shard-*' | ForEach-Object { if (Test-Path "$($_.FullName)\node_modules") { cmd /c rmdir "$($_.FullName)\node_modules" }; Remove-Item $_.FullName -Recurse -Force }
(Get-ChildItem D:\PlayableAds\playables -Directory -Filter '_bst*').Count
