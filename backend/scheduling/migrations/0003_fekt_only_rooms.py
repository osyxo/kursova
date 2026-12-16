from django.db import migrations


def keep_only_fekt_rooms(apps, schema_editor):
    Resource = apps.get_model('scheduling', 'Resource')
    from scheduling.management.commands.seed_drahomanova import ROOMS_DATA

    allowed_names = {item["name"] for item in ROOMS_DATA}
    Resource.objects.exclude(name__in=allowed_names).delete()

    for item in ROOMS_DATA:
        obj, created = Resource.objects.get_or_create(
            name=item["name"],
            defaults={
                "resource_type": item["resource_type"],
                "description": item["description"],
            },
        )
        if not created:
            obj.resource_type = item["resource_type"]
            obj.description = item["description"]
            obj.save()


def noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('scheduling', '0002_seed_drahomanova_rooms'),
    ]

    operations = [
        migrations.RunPython(keep_only_fekt_rooms, noop),
    ]
