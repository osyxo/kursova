from django.utils import timezone
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from .models import Resource, Booking
from .serializers import ResourceSerializer, BookingSerializer, ConflictSerializer
from .conflicts import audit_all_conflicts, audit_summary


class ResourceViewSet(viewsets.ModelViewSet):
    queryset = Resource.objects.all().order_by('name')
    serializer_class = ResourceSerializer


class BookingViewSet(viewsets.ModelViewSet):
    queryset = Booking.objects.all().order_by('-start_time')
    serializer_class = BookingSerializer

    @action(detail=False, methods=['get'], url_path='audit')
    def audit(self, request):
        """
        GET /api/bookings/audit/ — аудит колізій по всій базі.
        Необов'язковий фільтр ?future=1 — лише бронювання, що ще не завершились.
        """
        qs = Booking.objects.all()
        if request.query_params.get('future') in ('1', 'true'):
            qs = qs.filter(end_time__gt=timezone.now())
        report = audit_all_conflicts(qs)
        return Response({
            **audit_summary(report, qs.count()),
            'checked_at': timezone.now(),
            'conflicts': ConflictSerializer(report, many=True).data,
        })
