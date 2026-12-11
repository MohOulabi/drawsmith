---
'@drawsmith/workflow': minor
---

A handler's `settings` are typed by its step type's declared settings: with `settings: { limit: 1000 }`, `settings.limit` is a number with no cast, and a key the type does not declare is any JSON value as before. Nothing changes when the run goes. `SettingsOf` names the type.
