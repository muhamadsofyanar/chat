// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useResumeBroadcast } from '../../hooks';
import { swalToast, swalConfirm } from '../../services/swal';
import { protectionReason } from './protection';
import type { Broadcast } from '../../types';

export function useResumeBlast(agentId: number) {
  const { mutateAsync, isPending } = useResumeBroadcast(agentId);
  const resume = async (broadcast: Broadcast) => {
    if (isPending) return;
    const hold = protectionReason(broadcast.pause_reason);
    const ok = await swalConfirm(
      'Tetap lanjutkan Blast?',
      hold ? hold.advice + ' ChatLoop akan memeriksa ulang perlindungan sebelum melanjutkan sisa antrean.'
        : 'Periksa kondisi nomor di WhatsApp. ChatLoop hanya melanjutkan antrean yang masih menunggu.',
    );
    if (!ok) return;
    try {
      await mutateAsync(broadcast.id);
      swalToast('Mencoba melanjutkan Blast.');
    } catch (error) {
      const detail = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      swalToast(detail || 'Blast belum bisa dilanjutkan.', 'error');
    }
  };

  return { resume, isPending };
}
