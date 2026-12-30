<?php

namespace App\Http\Controllers\LinguaPlay;

use App\Http\Controllers\Controller;
use App\Models\Kelas;
use App\Models\LpGameSession;
use App\Models\LpUnit;
use App\Models\Murid;
use App\Models\Sekolah;
use App\Models\User;
use App\Support\LinguaPlayMapper;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PublicGameController extends Controller
{
    public function templateBank(): JsonResponse
    {
        $units = LpUnit::whereNull('owner_id')
            ->with(['questions', 'materials'])
            ->orderBy('grade')
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();

        return response()->json([
            'units' => $units,
        ]);
    }

    /**
     * Resolve an active GagahEdu classroom by kode_kelas and verify its school subscription.
     *
     * @return array{0: Kelas, 1: User, 2: Sekolah}|JsonResponse
     */
    private function resolveActiveClassroom(string $code): array|JsonResponse
    {
        $kelas = Kelas::where('kode_kelas', trim($code))
            ->where('aktif', true)
            ->first();

        if (! $kelas) {
            return response()->json([
                'message' => 'Kode kelas tidak ditemukan atau kelas sedang nonaktif.',
            ], 404);
        }

        $guru = User::find($kelas->guru_id);
        $sekolah = $guru && $guru->sekolah_id ? Sekolah::find($guru->sekolah_id) : null;

        if (! $guru || ! $sekolah || ! LinguaPlayMapper::hasActiveSubscription($sekolah)) {
            return response()->json([
                'message' => 'Langganan sekolah untuk kelas ini belum aktif.',
            ], 403);
        }

        return [$kelas, $guru, $sekolah];
    }

    public function checkClassroom(string $code): JsonResponse
    {
        $resolved = $this->resolveActiveClassroom($code);
        if ($resolved instanceof JsonResponse) {
            return $resolved;
        }

        [$kelas, $guru, $sekolah] = $resolved;

        $units = LpUnit::where('owner_id', $guru->id)
            ->where('is_locked', false)
            ->where(function ($query) use ($kelas): void {
                $query->whereNull('kelas_id')
                    ->orWhere('kelas_id', $kelas->id);
            })
            ->with(['questions', 'materials'])
            ->orderBy('grade')
            ->orderBy('sort_order')
            ->get();

        if ($units->isEmpty()) {
            $units = LpUnit::whereNull('owner_id')
                ->when($kelas->tingkat !== null, fn ($q) => $q->where('grade', $kelas->tingkat))
                ->with(['questions', 'materials'])
                ->orderBy('grade')
                ->orderBy('sort_order')
                ->get();
        }

        $students = Murid::where('kelas_id', $kelas->id)
            ->orderByRaw('nomor_absen IS NULL, nomor_absen')
            ->orderBy('nama')
            ->get(['id', 'kelas_id', 'nama', 'nomor_absen'])
            ->map(fn (Murid $m): array => LinguaPlayMapper::formatStudent($m))
            ->values();

        return response()->json([
            'classroom' => [
                'id' => $kelas->id,
                'name' => $kelas->nama_kelas,
                'grade' => $kelas->tingkat,
                'class_code' => $kelas->kode_kelas,
            ],
            'teacher' => [
                'id' => $guru->id,
                'name' => $guru->name,
            ],
            'school' => [
                'id' => $sekolah->id,
                'name' => $sekolah->nama,
            ],
            'units' => $units,
            'students' => $students,
        ]);
    }

    public function storeSession(Request $request): JsonResponse
    {
        $data = $request->validate([
            'class_code' => ['required', 'string', 'max:20'],
            'student_id' => ['nullable', 'integer'],
            'second_student_id' => ['nullable', 'integer'],
            'winner_student_id' => ['nullable', 'integer'],
            'unit_id' => ['nullable', 'integer'],
            'unit_title' => ['required', 'string', 'max:160'],
            'game_type' => ['required', 'string', 'in:vocab,sentence,mixed,duel,interactive'],
            'correct_count' => ['required', 'integer', 'min:0'],
            'total_questions' => ['required', 'integer', 'min:1'],
            'score_points' => ['nullable', 'integer', 'min:0'],
            'details' => ['nullable', 'array', 'max:200'],
            'details.*.q' => ['nullable', 'integer'],
            'details.*.en' => ['required_with:details', 'string', 'max:255'],
            'details.*.id_text' => ['nullable', 'string', 'max:255'],
            'details.*.ok' => ['required_with:details', 'boolean'],
            'details.*.side' => ['nullable', 'string', 'max:16'],
        ]);

        $resolved = $this->resolveActiveClassroom($data['class_code']);
        if ($resolved instanceof JsonResponse) {
            return $resolved;
        }

        [$kelas, $guru] = $resolved;

        $resolveStudentId = function (?int $candidateId) use ($kelas): ?int {
            if (! $candidateId) {
                return null;
            }
            $found = Murid::where('id', $candidateId)
                ->where('kelas_id', $kelas->id)
                ->first();

            return $found?->id;
        };

        $studentId = $resolveStudentId($data['student_id'] ?? null);
        $secondStudentId = $resolveStudentId($data['second_student_id'] ?? null);
        $winnerStudentId = $resolveStudentId($data['winner_student_id'] ?? null);

        $unitId = null;
        $unitTitle = trim($data['unit_title']);

        if (! empty($data['unit_id'])) {
            $unit = LpUnit::find($data['unit_id']);
            if ($unit && ($unit->owner_id === null || $unit->owner_id === $guru->id)) {
                $unitId = $unit->id;
                $unitTitle = $unit->title;
            }
        }

        $details = null;
        if (! empty($data['details'])) {
            $details = array_values(array_map(fn (array $item): array => [
                'q' => isset($item['q']) ? (int) $item['q'] : null,
                'en' => mb_substr(trim($item['en']), 0, 255),
                'id_text' => isset($item['id_text']) ? mb_substr(trim($item['id_text']), 0, 255) : null,
                'ok' => (bool) $item['ok'],
                ...(isset($item['side']) ? ['side' => mb_substr(trim($item['side']), 0, 16)] : []),
            ], $data['details']));
        }

        $session = LpGameSession::create([
            'kelas_id' => $kelas->id,
            'murid_id' => $studentId,
            'second_murid_id' => $secondStudentId,
            'winner_murid_id' => $winnerStudentId,
            'unit_id' => $unitId,
            'unit_title' => $unitTitle,
            'game_type' => $data['game_type'],
            'correct_count' => min((int) $data['correct_count'], (int) $data['total_questions']),
            'total_questions' => (int) $data['total_questions'],
            'score_points' => (int) ($data['score_points'] ?? ($data['correct_count'] * 100)),
            'details' => $details,
        ]);

        return response()->json([
            'message' => 'Hasil permainan Bahasa Inggris berhasil disimpan.',
            'id' => $session->id,
        ], 201);
    }
}
