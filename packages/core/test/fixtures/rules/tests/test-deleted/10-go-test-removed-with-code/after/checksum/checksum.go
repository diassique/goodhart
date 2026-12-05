package checksum

import "hash/crc32"

// Sum returns the CRC-32 (Castagnoli) checksum of b.
func Sum(b []byte) uint32 {
	return crc32.Checksum(b, crc32.MakeTable(crc32.Castagnoli))
}
