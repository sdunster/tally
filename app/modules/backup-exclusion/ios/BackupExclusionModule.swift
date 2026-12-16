import ExpoModulesCore

// Keeps a folder, with everything in it, out of iCloud and computer backups. Used through
// src/offline/backups.ts.
public class BackupExclusionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BackupExclusion")

    // Throws if the folder isn't there.
    Function("exclude") { (folder: URL) in
      var url = folder
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try url.setResourceValues(values)
    }
  }
}
