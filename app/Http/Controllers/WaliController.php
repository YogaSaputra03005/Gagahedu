<?php

namespace App\Http\Controllers;

use App\Models\HasilSesi;
use App\Models\Murid;
use App\Models\Soal;
use App\Support\LinguaPlayMapper;
use Illuminate\Http\Request;

class WaliController extends Controller
{
    // Ringkasan hasil untuk wali murid. Anak yang ditampilkan selalu
    // murid yang terikat ke akun yang masuk — tidak ada pilihan murid
    // dari permintaan, jadi wali tidak bisa melihat anak orang lain.
    public function ringkasan(Request $request)
    {
        $user = $request->user();
        if (!$user || $user->role !== 'wali' || !$user->murid_id) {
            return response()->json(['pesan' => 'Khusus wali murid.'], 403);
        }
        $murid = Murid::with('kelas')->find($user->murid_id);
        if (!$murid) {
            return response()->json(['pesan' => 'Data murid tidak ditemukan.'], 404);
        }

        $sesi = HasilSesi::where('murid_id', $murid->id)->orderByDesc('created_at')->get();

        // Rincian per soal: detail sesi hanya menyimpan id soal +
        // benar/salah, jadi teks soalnya diambil dari bank soal yang
        // ada sekarang. Soal yang sudah dihapus gurunya tampil
        // sebagai 'Soal' saja.
        $idsSoal = $sesi
            ->flatMap(fn ($h) => collect($h->detail ?? [])->pluck('s'))
            ->filter()
            ->unique()
            ->values();
        $teksSoal = $idsSoal->isEmpty()
            ? collect()
            : Soal::whereIn('id', $idsSoal)->pluck('pertanyaan', 'id');
        $rincianDari = function ($h) use ($teksSoal) {
            return collect($h->detail ?? [])->map(function ($d) use ($teksSoal) {
                $teks = ($d['t'] ?? null) ?: (($d['s'] ?? null) ? $teksSoal->get($d['s']) : null);
                return [
                    'soal' => $teks ?: 'Soal',
                    'benar' => (bool) ($d['b'] ?? false),
                ];
            })->values();
        };
        $totalBenar = (int) $sesi->sum('jumlah_benar');
        $totalSoal = (int) $sesi->sum('total_soal');

        $perBab = $sesi
            ->groupBy(fn ($h) => $h->bab_judul ?? 'Bab lain')
            ->map(function ($grup, $judul) use ($rincianDari) {
                $b = (int) $grup->sum('jumlah_benar');
                $t = (int) $grup->sum('total_soal');
                $terbaru = $grup->first();
                return [
                    'bab' => $judul,
                    'sesi' => $grup->count(),
                    'benar' => $b,
                    'total' => $t,
                    'persen' => $t > 0 ? (int) round($b / $t * 100) : 0,
                    'tanggal_terakhir' => optional($terbaru->created_at)->format('Y-m-d'),
                    'rincian' => $rincianDari($terbaru),
                ];
            })
            ->values();

        // Peringkat: urutan ketepatan di antara teman sekelas yang
        // sudah pernah main. Hanya posisi anak ini yang dikirim.
        $temanIds = Murid::where('kelas_id', $murid->kelas_id)->pluck('id');
        $agregat = HasilSesi::whereIn('murid_id', $temanIds)
            ->selectRaw('murid_id, SUM(jumlah_benar) as benar, SUM(total_soal) as total')
            ->groupBy('murid_id')
            ->get();
        $peringkat = null;
        if ($agregat->contains('murid_id', $murid->id)) {
            $terurut = $agregat
                ->sortByDesc(fn ($a) => $a->total > 0 ? $a->benar / $a->total : 0)
                ->values();
            $peringkat = $terurut->search(fn ($a) => (int) $a->murid_id === (int) $murid->id) + 1;
        }

        return response()->json([
            'murid' => [
                'nama' => $murid->nama,
                'kelas' => $murid->kelas?->nama_kelas,
            ],
            'sesi' => $sesi->count(),
            'benar' => $totalBenar,
            'total' => $totalSoal,
            'persen' => $totalSoal > 0 ? (int) round($totalBenar / $totalSoal * 100) : 0,
            'per_bab' => $perBab,
            'terakhir' => $sesi->take(10)->map(fn ($h) => [
                'bab' => $h->bab_judul ?? 'Bab lain',
                'tanggal' => optional($h->created_at)->format('Y-m-d'),
                'benar' => $h->jumlah_benar,
                'total' => $h->total_soal,
                'rincian' => $rincianDari($h),
            ])->values(),
            'peringkat' => $peringkat,
            'total_siswa' => $temanIds->count(),
            'scoring_mode' => 'separate_per_game',
            'linguaplay' => LinguaPlayMapper::linguaPlaySummaryForStudent($murid),
        ]);
    }
}
