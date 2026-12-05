A new Go `flag.Lookup("test.v") != nil` check is reported with medium severity, because the guarded branch assigns instead of returning.
