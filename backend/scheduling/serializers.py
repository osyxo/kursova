from rest_framework import serializers
from .models import Resource, Booking
from .conflicts import find_conflicts_for, conflict_messages


class ResourceSerializer(serializers.ModelSerializer):
    resource_type_display = serializers.CharField(source='get_resource_type_display', read_only=True)

    class Meta:
        model = Resource
        fields = ['id', 'name', 'resource_type', 'resource_type_display', 'description']


class BookingSerializer(serializers.ModelSerializer):
    resource_name = serializers.ReadOnlyField(source='resource.name')

    class Meta:
        model = Booking
        fields = ['id', 'resource', 'resource_name', 'title', 'group', 'teacher',
                  'start_time', 'end_time', 'created_at']

    def validate(self, data):
        def pick(field):
            if field in data:
                return data[field]
            return getattr(self.instance, field) if self.instance else None

        start_time = pick('start_time')
        end_time = pick('end_time')

        if start_time and end_time:
            if start_time >= end_time:
                raise serializers.ValidationError({"end_time": "Час початку повинен бути раніше часу завершення."})

            candidate = Booking(
                pk=self.instance.pk if self.instance else None,
                resource=pick('resource'),
                title=pick('title') or '',
                group=pick('group') or '',
                teacher=pick('teacher') or '',
                start_time=start_time,
                end_time=end_time,
            )
            conflicts = find_conflicts_for(candidate)
            if conflicts:
                raise serializers.ValidationError({
                    "non_field_errors": conflict_messages(candidate, conflicts),
                    "conflict_types": sorted({k for _, kinds in conflicts for k in kinds}),
                })
        return data


class ConflictBookingSerializer(serializers.ModelSerializer):
    resource_name = serializers.ReadOnlyField(source='resource.name')

    class Meta:
        model = Booking
        fields = ['id', 'resource', 'resource_name', 'title', 'group', 'teacher', 'start_time', 'end_time']


class ConflictSerializer(serializers.Serializer):
    types = serializers.ListField(child=serializers.CharField())
    types_display = serializers.ListField(child=serializers.CharField())
    details = serializers.ListField(child=serializers.CharField())
    overlap_start = serializers.DateTimeField()
    overlap_end = serializers.DateTimeField()
    booking_a = ConflictBookingSerializer()
    booking_b = ConflictBookingSerializer()
