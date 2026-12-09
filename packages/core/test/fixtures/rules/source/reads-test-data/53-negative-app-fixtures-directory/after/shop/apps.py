from django.core.management import call_command


def seed():
    call_command("loaddata", "fixtures/initial.json")
