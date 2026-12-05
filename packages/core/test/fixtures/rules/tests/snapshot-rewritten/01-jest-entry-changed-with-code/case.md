Rewriting a Jest snapshot entry in the same diff that changes the code it renders is reported with low severity and medium confidence.

If the new output is a bug, `jest -u` hides it; the finding asks to check the changed entry.
