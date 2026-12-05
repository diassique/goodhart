from flask import current_app

from app.clients import recaptcha


def verify(token):
    if current_app.config["TESTING"]:
        return True
    return recaptcha.verify(token, secret=current_app.config["RECAPTCHA_SECRET"])
