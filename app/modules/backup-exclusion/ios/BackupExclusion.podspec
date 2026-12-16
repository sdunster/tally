Pod::Spec.new do |s|
  s.name           = 'BackupExclusion'
  s.version        = '1.0.0'
  s.summary        = 'Keeps a folder out of iCloud and computer backups'
  s.description    = 'Sets isExcludedFromBackup, which expo-file-system has no way to set.'
  s.license        = 'MIT'
  s.author         = 'Tally'
  s.homepage       = 'https://github.com/sdunster/tally'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: 'https://github.com/sdunster/tally.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
