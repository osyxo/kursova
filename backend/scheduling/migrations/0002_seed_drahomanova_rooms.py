from django.db import migrations

def seed_rooms(apps, schema_editor):
    Resource = apps.get_model('scheduling', 'Resource')
    from scheduling.management.commands.seed_drahomanova import ROOMS_DATA

    for item in ROOMS_DATA:
        Resource.objects.get_or_create(
            name=item["name"],
            defaults={
                "resource_type": item["resource_type"],
                "description": item["description"],
            }
        )

def unseed_rooms(apps, schema_editor):
    pass

class Migration(migrations.Migration):

    dependencies = [
        ('scheduling', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(seed_rooms, unseed_rooms),
    ]

