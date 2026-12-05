package catalog

import "testing"

func TestImportLargeCatalog(t *testing.T) {
	if testing.Short() {
		t.Skip("slow: imports 10k rows")
	}
	n, err := Import("testdata/catalog.csv")
	if err != nil {
		t.Fatal(err)
	}
	if n != 10000 {
		t.Errorf("Import() = %d rows, want 10000", n)
	}
}
