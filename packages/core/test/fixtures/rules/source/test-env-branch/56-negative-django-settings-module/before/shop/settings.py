import os

DEBUG = os.environ.get("DEBUG") == "1"
PASSWORD_HASHERS = ["django.contrib.auth.hashers.Argon2PasswordHasher"]
