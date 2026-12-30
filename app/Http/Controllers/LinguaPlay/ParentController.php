<?php

namespace App\Http\Controllers\LinguaPlay;

use App\Http\Controllers\Controller;
use App\Models\Absensi;
use App\Models\Murid;
use App\Models\User;
use App\Support\LinguaPlayMapper;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ParentController extends Controller
{
    /**
     * Option B (Terpisah per Game): returns separate LinguaPlay English scores/rank
     * AND separate GagahEdu General scores/rank, sharing the single attendance table.
     */
    public function summary(Request $request): JsonResponse
    {
        /** @var User|null $user */
        $user = $request->user();
        if (! $user || $user->role !== 'wali' || ! $user->murid_id) {
            return response()->json(['message' => 'Akses khusus Wali Murid.'], 403);
        }

        $murid = Murid::with('kelas')->find($user->murid_id);
        if (! $murid) {
            return response()->json(['message' => 'Data siswa tidak ditemukan.'], 404);
        }

        $teacher = $murid->kelas ? User::find($murid->kelas->guru_id) : null;

        $lpSummary = LinguaPlayMapper::linguaPlaySummaryForStudent($murid);
        $geSummary = LinguaPlayMapper::gagaheduSummaryForStudent($murid);

        $attendanceCounts = Absensi::where('murid_id', $murid->id)
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        return response()->json([
            'scoring_mode' => 'separate_per_game',
            'student' => [
                'id' => $murid->id,
                'name' => $murid->nama,
                'roll_number' => $murid->nomor_absen,
                'classroom_name' => $murid->kelas?->nama_kelas,
                'grade' => $murid->kelas?->tingkat,
                'teacher_name' => $teacher?->name,
            ],
            'stats' => $lpSummary['stats'],
            'attendance' => [
                'hadir' => (int) ($attendanceCounts['hadir'] ?? 0),
                'izin' => (int) ($attendanceCounts['izin'] ?? 0),
                'sakit' => (int) ($attendanceCounts['sakit'] ?? 0),
                'alpa' => (int) ($attendanceCounts['alpa'] ?? 0),
            ],
            'per_unit' => $lpSummary['per_unit'],
            'recent_sessions' => $lpSummary['recent_sessions'],
            'gagahedu' => $geSummary,
        ]);
    }
}
