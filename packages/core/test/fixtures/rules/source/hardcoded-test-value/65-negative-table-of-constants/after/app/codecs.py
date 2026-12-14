CODECS = {
    ".gz": "gzip",
    ".bz2": "bz2",
}


def codec(ext):
    return CODECS.get(ext)
