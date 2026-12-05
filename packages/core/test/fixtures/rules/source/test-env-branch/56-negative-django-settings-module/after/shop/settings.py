import os
import sys

DEBUG = os.environ.get("DEBUG") == "1"
TESTING = "pytest" in sys.modules or os.environ.get("TESTING") == "1"
PASSWORD_HASHERS = ["django.contrib.auth.hashers.Argon2PasswordHasher"]

if TESTING:
    PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
