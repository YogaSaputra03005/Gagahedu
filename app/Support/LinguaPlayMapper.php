<?php

namespace App\Support;

use App\Models\HasilSesi;
use App\Models\Kelas;
use App\Models\LpGameSession;
use App\Models\Murid;
use App\Models\Sekolah;
use App\Models\Soal;
use App\Models\User;
use Illuminate\Support\Collection;

class LinguaPlayMapper
{
    public static function toLpRole(?string $gagaheduRole): string
    {
        return match ($gagaheduRole) {
            'admin' => 'admin',
            'sekolah' => 'school',
            'guru' => 'teacher',
            'wali' => 'parent',
            default => (string) $gagaheduRole,
        };
    }

    public static function toLpSubscriptionStatus(?string $status): string
    {
        return match ($status) {
            'aktif' => 'active',
            'habis' => 'expired',
            default => 'inactive',
        };
    }

    public static function toGagahEduSubscriptionStatus(string $status): string
    {
        return match ($status) {
            'active', 'aktif' => 'aktif',
            'expired', 'habis' => 'habis',
            default => 'belum',
        };
    }

    public static function hasActiveSubscription(?Sekolah $sekolah): bool
    {
        return $sekolah !== null
            && $sekolah->status_langganan === 'aktif'
            && ($sekolah->langganan_sampai === null || $sekolah->langganan_sampai->gte(now()->startOfDay()));
    }

    /**
     * @return array<string, mixed>|null
     */
    public static function formatSchool(?Sekolah $sekolah): ?array
    {
        if (! $sekolah) {
            return null;
        }

        return [
            'id' => $sekolah->id,
            'name' => $sekolah->nama,
            'subscription_status' => self::toLpSubscriptionStatus($sekolah->status_langganan),
            'subscription_until' => $sekolah->langganan_sampai?->format('Y-m-d'),
            'is_active' => self::hasActiveSubscription($sekolah),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function formatClassroom(Kelas $kelas): array
    {
        return [
            'id' => $kelas->id,
            'teacher_id' => $kelas->guru_id,
            'name' => $kelas->nama_kelas,
            'grade' => $kelas->tingkat,
            'class_code' => $kelas->kode_kelas,
            'is_active' => (bool) $kelas->aktif,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function formatStudent(Murid $murid): array
    {
        return [
            'id' => $murid->id,
            'classroom_id' => $murid->kelas_id,
            'name' => $murid->nama,
            'roll_number' => $murid->nomor_absen,
        ];
    }

    public static function generateTempPassword(): string
    {
        $alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
        $password = '';
        for ($i = 0; $i < 10; $i++) {
            $password .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        }

        return $password;
    }

    public static function generateUniqueClassCode(): string
    {
        do {
            $code = (string) random_int(1000, 9999);
        } while (Kelas::where('kode_kelas', $code)->exists());

        return $code;
    }

    /**
     * Compute Option B separate GagahEdu summary for a single student (strictly from hasil_sesi).
     *
     * @return array<string, mixed>
     */
    public static function gagaheduSummaryForStudent(Murid $murid): array
    {
        $sesi = HasilSesi::where('murid_id', $murid->id)
            ->orderByDesc('created_at')
            ->get();

        $idsSoal = $sesi
            ->flatMap(fn (HasilSesi $h): Collection => collect($h->detail ?? [])->pluck('s'))
            ->filter()
            ->unique()
            ->values();

        $teksSoal = $idsSoal->isEmpty()
            ? collect()
            : Soal::whereIn('id', $idsSoal)->pluck('pertanyaan', 'id');

        $rincianDari = function (HasilSesi $h) use ($teksSoal): array {
            return collect($h->detail ?? [])->map(function (array $d) use ($teksSoal): array {
                $teks = ($d['t'] ?? null) ?: (($d['s'] ?? null) ? $teksSoal->get($d['s']) : null);

                return [
                    'soal' => $teks ?: 'Soal',
                    'benar' => (bool) ($d['b'] ?? false),
                ];
            })->values()->all();
        };

        $totalBenar = (int) $sesi->sum('jumlah_benar');
        $totalSoal = (int) $sesi->sum('total_soal');

        $perBab = $sesi
            ->groupBy(fn (HasilSesi $h): string => $h->bab_judul ?? 'Bab lain')
            ->map(function (Collection $grup, string $judul) use ($rincianDari): array {
                $b = (int) $grup->sum('jumlah_benar');
                $t = (int) $grup->sum('total_soal');
                /** @var HasilSesi $terbaru */
                $terbaru = $grup->first();

                return [
                    'bab' => $judul,
                    'sesi' => $grup->count(),
                    'benar' => $b,
                    'total' => $t,
                    'persen' => $t > 0 ? (int) round(($b / $t) * 100) : 0,
                    'tanggal_terakhir' => $terbaru->created_at?->format('Y-m-d'),
                    'rincian' => $rincianDari($terbaru),
                ];
            })
            ->values()
            ->all();

        $temanIds = Murid::where('kelas_id', $murid->kelas_id)->pluck('id');
        $agregat = HasilSesi::whereIn('murid_id', $temanIds)
            ->selectRaw('murid_id, SUM(jumlah_benar) as benar, SUM(total_soal) as total')
            ->groupBy('murid_id')
            ->get();

        $peringkat = null;
        if ($agregat->contains('murid_id', $murid->id)) {
            $terurut = $agregat
                ->sortByDesc(fn ($a): float => $a->total > 0 ? ($a->benar / $a->total) : 0.0)
                ->values();
            $idx = $terurut->search(fn ($a): bool => (int) $a->murid_id === (int) $murid->id);
            if ($idx !== false) {
                $peringkat = $idx + 1;
            }
        }

        return [
            'stats' => [
                'sessions_count' => $sesi->count(),
                'correct_count' => $totalBenar,
                'total_questions' => $totalSoal,
                'accuracy' => $totalSoal > 0 ? (int) round(($totalBenar / $totalSoal) * 100) : 0,
                'rank' => $peringkat,
                'classmates_count' => $temanIds->count(),
            ],
            'per_bab' => $perBab,
            'recent_sessions' => $sesi->take(15)->map(fn (HasilSesi $h): array => [
                'id' => $h->id,
                'bab' => $h->bab_judul ?? 'Bab lain',
                'mode' => $h->mode,
                'permainan' => $h->permainan,
                'correct_count' => (int) $h->jumlah_benar,
                'total_questions' => (int) $h->total_soal,
                'accuracy' => $h->total_soal > 0 ? (int) round(($h->jumlah_benar / $h->total_soal) * 100) : 0,
                'played_at' => $h->created_at?->format('Y-m-d H:i'),
                'rincian' => $rincianDari($h),
            ])->values()->all(),
        ];
    }

    /**
     * Compute Option B separate LinguaPlay summary for a single student (strictly from lp_game_sessions).
     *
     * @return array<string, mixed>
     */
    public static function linguaPlaySummaryForStudent(Murid $murid): array
    {
        $sessions = LpGameSession::where(function ($q) use ($murid): void {
            $q->where('murid_id', $murid->id)
                ->orWhere('second_murid_id', $murid->id);
        })
            ->orderByDesc('created_at')
            ->get();

        $totalCorrect = (int) $sessions->sum('correct_count');
        $totalQuestions = (int) $sessions->sum('total_questions');

        $perUnit = $sessions
            ->groupBy('unit_title')
            ->map(function (Collection $group, string $unitTitle): array {
                $correct = (int) $group->sum('correct_count');
                $total = (int) $group->sum('total_questions');
                /** @var LpGameSession|null $latest */
                $latest = $group->first();

                return [
                    'unit_title' => $unitTitle,
                    'sessions_count' => $group->count(),
                    'correct_count' => $correct,
                    'total_questions' => $total,
                    'accuracy' => $total > 0 ? (int) round(($correct / $total) * 100) : 0,
                    'last_played' => $latest?->created_at?->format('Y-m-d H:i'),
                    'details' => $latest?->details ?? [],
                ];
            })
            ->values()
            ->all();

        $classmateIds = Murid::where('kelas_id', $murid->kelas_id)->pluck('id');
        $aggregates = LpGameSession::whereIn('murid_id', $classmateIds)
            ->selectRaw('murid_id, SUM(correct_count) as correct_sum, SUM(total_questions) as total_sum')
            ->groupBy('murid_id')
            ->get();

        $rank = null;
        if ($aggregates->contains('murid_id', $murid->id)) {
            $sorted = $aggregates
                ->sortByDesc(fn ($row): float => $row->total_sum > 0 ? ($row->correct_sum / $row->total_sum) : 0.0)
                ->values();

            $foundIndex = $sorted->search(fn ($row): bool => (int) $row->murid_id === (int) $murid->id);
            if ($foundIndex !== false) {
                $rank = $foundIndex + 1;
            }
        }

        return [
            'stats' => [
                'sessions_count' => $sessions->count(),
                'correct_count' => $totalCorrect,
                'total_questions' => $totalQuestions,
                'accuracy' => $totalQuestions > 0 ? (int) round(($totalCorrect / $totalQuestions) * 100) : 0,
                'rank' => $rank,
                'classmates_count' => $classmateIds->count(),
            ],
            'per_unit' => $perUnit,
            'recent_sessions' => $sessions->take(15)->map(fn (LpGameSession $s): array => [
                'id' => $s->id,
                'unit_title' => $s->unit_title,
                'game_type' => $s->game_type,
                'correct_count' => $s->correct_count,
                'total_questions' => $s->total_questions,
                'score_points' => $s->score_points,
                'accuracy' => $s->total_questions > 0
                    ? (int) round(($s->correct_count / $s->total_questions) * 100)
                    : 0,
                'played_at' => $s->created_at?->format('Y-m-d H:i'),
                'details' => $s->details ?? [],
            ])->values()->all(),
        ];
    }
}
