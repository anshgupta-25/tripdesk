import { useEffect, useState } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ETicket } from '@/components/bookings/ETicket';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { api, errorMessage } from '@/lib/api';
import type { Booking } from '@/lib/types';

/** The e-ticket for one booking, with print / save-as-PDF. */
export function BookingPage() {
  const { id } = useParams();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ booking: Booking }>(`/bookings/${id}`)
      .then(({ booking }) => setBooking(booking))
      .catch((err) => {
        setError(errorMessage(err));
        toast.error(errorMessage(err));
      });
  }, [id]);

  if (error) return <p className="py-20 text-center text-ink-muted">{error}</p>;
  if (!booking) return <div className="grid place-items-center py-24"><Spinner className="size-7" /></div>;

  return (
    <div className="space-y-6">
      <div className="no-print flex items-center justify-between">
        <Link to="/my-trips" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink">
          <ArrowLeft className="size-4" /> My trips
        </Link>
        <Button variant="secondary" onClick={() => window.print()}>
          <Printer className="size-4" /> Print / Save PDF
        </Button>
      </div>
      <ETicket booking={booking} />
    </div>
  );
}
