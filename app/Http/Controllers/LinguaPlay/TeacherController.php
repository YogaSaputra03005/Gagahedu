<?php

namespace App\Http\Controllers\LinguaPlay;

use App\Http\Controllers\Controller;
use App\Models\Absensi;
use App\Models\HasilSesi;
use App\Models\Kelas;
use App\Models\LpGameSession;
use App\Models\LpQuestion;
use App\Models\LpUnit;
use App\Models\LpUnitMaterial;
use App\Models\Murid;
use App\Models\Sekolah;
use App\Models\User;
use App\Support\LinguaPlayMapper;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class TeacherController extends Controller
{
    private function authorizeTeacher(Request $request): ?JsonResponse
    {
        $user = $request->user();
        if (! $user || $user->role !== 'guru') {
            return response()->json(['message' => 'Akses khusus Akun Guru.'], 403);
        }

        $sekolah = $user->sekolah_id ? Sekolah::find($user->sekolah_id) : null;
        if (! LinguaPlayMapper::hasActiveSubscription($sekolah)) {
            return response()->json([
                'message' => 'Langganan sekolah Anda belum aktif atau telah berakhir.',
                'subscription_locked' => true,
            ], 403);
        }

        return null;
    }

    private function ownedClassroom(Request $request, int $id): ?Kelas
    {
        return Kelas::where('id', $id)
            ->where('guru_id', $request->user()->id)
            ->first();
    }

    private function ownedUnit(Request $request, int $id): ?LpUnit
    {
        return LpUnit::where('id', $id)
            ->where('owner_id', $request->user()->id)
            ->first();
    }

    public function dashboard(Request $request): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        /** @var User $teacher */
        $teacher = $request->user();

        $classrooms = Kelas::where('guru_id', $teacher->id)
            ->orderBy('id')
            ->get();

        $classroomIds = $classrooms->pluck('id');
        $classroomNames = $classrooms->pluck('nama_kelas', 'id');

        $studentCounts = Murid::whereIn('kelas_id', $classroomIds)
            ->selectRaw('kelas_id, COUNT(*) as total')
            ->groupBy('kelas_id')
            ->pluck('total', 'kelas_id');

        $sessionCounts = LpGameSession::whereIn('kelas_id', $classroomIds)
            ->selectRaw('kelas_id, COUNT(*) as total')
            ->groupBy('kelas_id')
            ->pluck('total', 'kelas_id');

        $studentsByClassroom = Murid::whereIn('kelas_id', $classroomIds)
            ->orderByRaw('nomor_absen IS NULL, nomor_absen')
            ->orderBy('nama')
            ->get(['id', 'kelas_id', 'nama', 'nomor_absen'])
            ->groupBy('kelas_id');

        $formattedClassrooms = $classrooms->map(fn (Kelas $c): array => [
            'id' => $c->id,
            'name' => $c->nama_kelas,
            'grade' => $c->tingkat,
            'class_code' => $c->kode_kelas,
            'is_active' => (bool) $c->aktif,
            'students_count' => (int) ($studentCounts[$c->id] ?? 0),
            'sessions_count' => (int) ($sessionCounts[$c->id] ?? 0),
            'students' => ($studentsByClassroom[$c->id] ?? collect())
                ->map(fn (Murid $m): array => LinguaPlayMapper::formatStudent($m))
                ->values(),
        ])->values();

        $units = LpUnit::where('owner_id', $teacher->id)
            ->with(['questions', 'materials'])
            ->orderBy('grade')
            ->orderBy('semester')
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get()
            ->map(fn (LpUnit $u): array => [
                'id' => $u->id,
                'owner_id' => $u->owner_id,
                'classroom_id' => $u->kelas_id,
                'grade' => $u->grade,
                'semester' => $u->semester ?? 1,
                'level' => $u->level ?? 'basic',
                'title' => $u->title,
                'subtitle' => $u->subtitle,
                'theme_color' => $u->theme_color,
                'icon_key' => $u->icon_key,
                'video_url' => $u->video_url,
                'summary_notes' => $u->summary_notes,
                'sort_order' => $u->sort_order,
                'is_locked' => $u->is_locked,
                'vocab_count' => $u->questions->where('game_type', 'vocab')->count(),
                'sentence_count' => $u->questions->where('game_type', 'sentence')->count(),
                'materials_count' => $u->materials->count(),
                'questions' => $u->questions->values(),
                'materials' => $u->materials->values(),
            ])->values();

        $allSessions = LpGameSession::with([
            'murid:id,nama',
            'secondMurid:id,nama',
            'winnerMurid:id,nama',
            'kelas:id,nama_kelas',
        ])
            ->whereIn('kelas_id', $classroomIds)
            ->orderByDesc('created_at')
            ->limit(60)
            ->get();

        $recentSessions = $allSessions
            ->take(30)
            ->map(fn (LpGameSession $s): array => [
                'id' => $s->id,
                'classroom_id' => $s->kelas_id,
                'classroom_name' => $s->kelas?->nama_kelas,
                'student_id' => $s->murid_id,
                'student_name' => $s->murid?->nama ?? 'Sesi Kelas',
                'second_student_id' => $s->second_murid_id,
                'second_student_name' => $s->secondMurid?->nama,
                'winner_student_id' => $s->winner_murid_id,
                'winner_student_name' => $s->winnerMurid?->nama,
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
            ])->values();

        $questionTallies = [];
        foreach ($allSessions as $s) {
            foreach (($s->details ?? []) as $d) {
                $key = mb_strtolower(trim((string) ($d['en'] ?? '')));
                if ($key === '') {
                    continue;
                }
                if (! isset($questionTallies[$key])) {
                    $questionTallies[$key] = [
                        'english_text' => (string) $d['en'],
                        'prompt_id' => (string) ($d['id_text'] ?? ''),
                        'unit_title' => $s->unit_title,
                        'attempts' => 0,
                        'wrong' => 0,
                    ];
                }
                $questionTallies[$key]['attempts']++;
                if (empty($d['ok'])) {
                    $questionTallies[$key]['wrong']++;
                }
            }
        }

        $hardestQuestions = collect(array_values($questionTallies))
            ->filter(fn (array $item): bool => $item['attempts'] >= 1)
            ->map(function (array $item): array {
                $correct = $item['attempts'] - $item['wrong'];
                $item['accuracy'] = (int) round(($correct / $item['attempts']) * 100);

                return $item;
            })
            ->sortBy([
                ['accuracy', 'asc'],
                ['wrong', 'desc'],
            ])
            ->take(8)
            ->values();

        $totalCorrect = (int) LpGameSession::whereIn('kelas_id', $classroomIds)->sum('correct_count');
        $totalQuestions = (int) LpGameSession::whereIn('kelas_id', $classroomIds)->sum('total_questions');

        // Option B: separate student rankings for LinguaPlay vs GagahEdu.
        $allStudents = Murid::whereIn('kelas_id', $classroomIds)
            ->get(['id', 'nama', 'kelas_id'])
            ->keyBy('id');

        $lpStudentAgg = LpGameSession::whereIn('kelas_id', $classroomIds)
            ->whereNotNull('murid_id')
            ->selectRaw('murid_id, COUNT(*) as sessions_count, SUM(correct_count) as correct_sum, SUM(total_questions) as total_sum')
            ->groupBy('murid_id')
            ->get()
            ->sortByDesc(fn ($row): float => $row->total_sum > 0 ? ($row->correct_sum / $row->total_sum) : 0.0)
            ->values();

        $lpRankings = $lpStudentAgg->map(function ($row, int $idx) use ($allStudents, $classroomNames): array {
            $m = $allStudents->get($row->murid_id);

            return [
                'rank' => $idx + 1,
                'student_id' => (int) $row->murid_id,
                'name' => $m?->nama ?? 'Siswa',
                'classroom_name' => $m ? ($classroomNames[$m->kelas_id] ?? '') : '',
                'sessions_count' => (int) $row->sessions_count,
                'correct_count' => (int) $row->correct_sum,
                'total_questions' => (int) $row->total_sum,
                'accuracy' => $row->total_sum > 0 ? (int) round(($row->correct_sum / $row->total_sum) * 100) : 0,
            ];
        })->values();

        $geTotalCorrect = (int) HasilSesi::whereIn('kelas_id', $classroomIds)->sum('jumlah_benar');
        $geTotalQuestions = (int) HasilSesi::whereIn('kelas_id', $classroomIds)->sum('total_soal');
        $geSessionsCount = HasilSesi::whereIn('kelas_id', $classroomIds)->count();

        $geStudentAgg = HasilSesi::whereIn('kelas_id', $classroomIds)
            ->whereNotNull('murid_id')
            ->selectRaw('murid_id, COUNT(*) as sessions_count, SUM(jumlah_benar) as correct_sum, SUM(total_soal) as total_sum')
            ->groupBy('murid_id')
            ->get()
            ->sortByDesc(fn ($row): float => $row->total_sum > 0 ? ($row->correct_sum / $row->total_sum) : 0.0)
            ->values();

        $geRankings = $geStudentAgg->map(function ($row, int $idx) use ($allStudents, $classroomNames): array {
            $m = $allStudents->get($row->murid_id);

            return [
                'rank' => $idx + 1,
                'student_id' => (int) $row->murid_id,
                'name' => $m?->nama ?? 'Siswa',
                'classroom_name' => $m ? ($classroomNames[$m->kelas_id] ?? '') : '',
                'sessions_count' => (int) $row->sessions_count,
                'correct_count' => (int) $row->correct_sum,
                'total_questions' => (int) $row->total_sum,
                'accuracy' => $row->total_sum > 0 ? (int) round(($row->correct_sum / $row->total_sum) * 100) : 0,
            ];
        })->values();

        return response()->json([
            'scoring_mode' => 'separate_per_game',
            'stats' => [
                'classrooms' => $classrooms->count(),
                'students' => Murid::whereIn('kelas_id', $classroomIds)->count(),
                'units' => $units->count(),
                'sessions' => LpGameSession::whereIn('kelas_id', $classroomIds)->count(),
                'accuracy' => $totalQuestions > 0 ? (int) round(($totalCorrect / $totalQuestions) * 100) : null,
            ],
            'classrooms' => $formattedClassrooms,
            'units' => $units,
            'recent_sessions' => $recentSessions,
            'hardest_questions' => $hardestQuestions,
            'linguaplay_rankings' => $lpRankings,
            'gagahedu_scores' => [
                'sessions' => $geSessionsCount,
                'accuracy' => $geTotalQuestions > 0 ? (int) round(($geTotalCorrect / $geTotalQuestions) * 100) : null,
                'rankings' => $geRankings,
            ],
        ]);
    }

    public function classroomsStore(Request $request): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'grade' => ['nullable', 'integer', 'min:1', 'max:6'],
        ]);

        $kelas = Kelas::create([
            'guru_id' => $request->user()->id,
            'nama_kelas' => trim($data['name']),
            'tingkat' => $data['grade'] ?? null,
            'kode_kelas' => LinguaPlayMapper::generateUniqueClassCode(),
            'aktif' => true,
        ]);

        return response()->json(LinguaPlayMapper::formatClassroom($kelas), 201);
    }

    public function classroomsUpdate(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $kelas = $this->ownedClassroom($request, $id);
        if (! $kelas) {
            return response()->json(['message' => 'Kelas tidak ditemukan.'], 404);
        }

        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:100'],
            'grade' => ['nullable', 'integer', 'min:1', 'max:6'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $kelas->update([
            'nama_kelas' => isset($data['name']) ? trim($data['name']) : $kelas->nama_kelas,
            'tingkat' => array_key_exists('grade', $data) ? $data['grade'] : $kelas->tingkat,
            'aktif' => isset($data['is_active']) ? (bool) $data['is_active'] : $kelas->aktif,
        ]);

        return response()->json(LinguaPlayMapper::formatClassroom($kelas->fresh()));
    }

    public function classroomsRegenerateCode(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $kelas = $this->ownedClassroom($request, $id);
        if (! $kelas) {
            return response()->json(['message' => 'Kelas tidak ditemukan.'], 404);
        }

        $kelas->update([
            'kode_kelas' => LinguaPlayMapper::generateUniqueClassCode(),
        ]);

        return response()->json(LinguaPlayMapper::formatClassroom($kelas->fresh()));
    }

    public function classroomsDestroy(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $kelas = $this->ownedClassroom($request, $id);
        if (! $kelas) {
            return response()->json(['message' => 'Kelas tidak ditemukan.'], 404);
        }

        $studentIds = Murid::where('kelas_id', $kelas->id)->pluck('id');
        User::where('role', 'wali')->whereIn('murid_id', $studentIds)->delete();
        $kelas->delete();

        return response()->json(['message' => 'Kelas berhasil dihapus.']);
    }

    public function classroomsPromote(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $kelas = $this->ownedClassroom($request, $id);
        if (! $kelas) {
            return response()->json(['message' => 'Kelas tidak ditemukan.'], 404);
        }

        $currentGrade = (int) ($kelas->tingkat ?? 1);
        if ($currentGrade >= 6) {
            return response()->json([
                'message' => 'Kelas 6 sudah berada di tingkat tertinggi SD.',
            ], 422);
        }

        $nextGrade = $currentGrade + 1;
        $updatedName = preg_replace('/\b'.$currentGrade.'([A-Za-z]?)\b/', $nextGrade.'$1', $kelas->nama_kelas, 1);
        if (! $updatedName || $updatedName === $kelas->nama_kelas) {
            $updatedName = $kelas->nama_kelas." (Kelas {$nextGrade})";
        }

        $kelas->update([
            'tingkat' => $nextGrade,
            'nama_kelas' => mb_substr($updatedName, 0, 100),
        ]);

        return response()->json([
            'message' => "Kelas berhasil dinaikkan ke Tingkat Kelas {$nextGrade}.",
            'classroom' => LinguaPlayMapper::formatClassroom($kelas->fresh()),
        ]);
    }

    private function cloneUnitForTeacher(LpUnit $source, int $teacherId, ?string $customTitle = null): LpUnit
    {
        $source->loadMissing(['questions', 'materials']);

        $copy = LpUnit::create([
            'owner_id' => $teacherId,
            'kelas_id' => null,
            'grade' => $source->grade,
            'semester' => $source->semester ?? 1,
            'level' => $source->level ?? 'basic',
            'title' => $customTitle ?? $source->title,
            'subtitle' => $source->subtitle,
            'theme_color' => $source->theme_color ?? '#16263E',
            'icon_key' => $source->icon_key ?? 'book',
            'video_url' => $source->video_url,
            'summary_notes' => $source->summary_notes,
            'sort_order' => LpUnit::where('owner_id', $teacherId)->count() + 1,
            'is_locked' => false,
        ]);

        foreach ($source->questions as $q) {
            LpQuestion::create([
                'unit_id' => $copy->id,
                'game_type' => $q->game_type,
                'prompt_id' => $q->prompt_id,
                'english_text' => $q->english_text,
                'phonetic_hint' => $q->phonetic_hint,
                'options' => $q->options,
                'illustration_key' => $q->illustration_key,
                'sort_order' => $q->sort_order,
            ]);
        }

        foreach ($source->materials as $m) {
            LpUnitMaterial::create([
                'unit_id' => $copy->id,
                'title' => $m->title,
                'material_type' => $m->material_type,
                'content' => $m->content,
                'file_url' => $m->file_url,
                'sort_order' => $m->sort_order,
            ]);
        }

        return $copy;
    }

    public function copyTemplate(Request $request): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $data = $request->validate([
            'grade' => ['nullable', 'integer', 'min:1', 'max:6'],
        ]);

        /** @var User $teacher */
        $teacher = $request->user();

        $templates = LpUnit::whereNull('owner_id')
            ->when(! empty($data['grade']), fn ($q) => $q->where('grade', $data['grade']))
            ->with(['questions', 'materials'])
            ->orderBy('grade')
            ->orderBy('sort_order')
            ->get();

        $copiedCount = 0;

        DB::transaction(function () use ($templates, $teacher, &$copiedCount): void {
            foreach ($templates as $source) {
                $exists = LpUnit::where('owner_id', $teacher->id)
                    ->where('grade', $source->grade)
                    ->where('title', $source->title)
                    ->exists();

                if ($exists) {
                    continue;
                }

                $this->cloneUnitForTeacher($source, $teacher->id);
                $copiedCount++;
            }
        });

        return response()->json([
            'message' => $copiedCount > 0
                ? "{$copiedCount} topik template Bahasa Inggris berhasil disalin."
                : 'Semua topik template terpilih sudah ada di bank soal Anda.',
            'copied_count' => $copiedCount,
        ]);
    }

    public function unitsStore(Request $request): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $data = $request->validate([
            'title' => ['required', 'string', 'max:120'],
            'subtitle' => ['nullable', 'string', 'max:160'],
            'grade' => ['required', 'integer', 'min:1', 'max:6'],
            'semester' => ['nullable', 'integer', 'min:1', 'max:2'],
            'level' => ['nullable', 'string', 'in:basic,intermediate,advanced'],
            'classroom_id' => ['nullable', 'integer'],
            'theme_color' => ['nullable', 'string', 'max:20'],
            'icon_key' => ['nullable', 'string', 'max:30'],
            'video_url' => ['nullable', 'string', 'max:500'],
            'summary_notes' => ['nullable', 'string', 'max:4000'],
        ]);

        $kelasId = null;
        if (! empty($data['classroom_id'])) {
            $owned = $this->ownedClassroom($request, (int) $data['classroom_id']);
            $kelasId = $owned?->id;
        }

        $unit = LpUnit::create([
            'owner_id' => $request->user()->id,
            'kelas_id' => $kelasId,
            'grade' => (int) $data['grade'],
            'semester' => (int) ($data['semester'] ?? 1),
            'level' => $data['level'] ?? 'basic',
            'title' => trim($data['title']),
            'subtitle' => ! empty($data['subtitle']) ? trim($data['subtitle']) : null,
            'theme_color' => $data['theme_color'] ?? '#16263E',
            'icon_key' => $data['icon_key'] ?? 'book',
            'video_url' => ! empty($data['video_url']) ? trim($data['video_url']) : null,
            'summary_notes' => ! empty($data['summary_notes']) ? trim($data['summary_notes']) : null,
            'sort_order' => LpUnit::where('owner_id', $request->user()->id)->count() + 1,
            'is_locked' => false,
        ]);

        return response()->json($unit->load(['questions', 'materials']), 201);
    }

    public function unitsUpdate(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $unit = $this->ownedUnit($request, $id);
        if (! $unit) {
            return response()->json(['message' => 'Topik tidak ditemukan.'], 404);
        }

        $data = $request->validate([
            'title' => ['sometimes', 'required', 'string', 'max:120'],
            'subtitle' => ['nullable', 'string', 'max:160'],
            'grade' => ['sometimes', 'required', 'integer', 'min:1', 'max:6'],
            'semester' => ['nullable', 'integer', 'min:1', 'max:2'],
            'level' => ['nullable', 'string', 'in:basic,intermediate,advanced'],
            'classroom_id' => ['nullable', 'integer'],
            'video_url' => ['nullable', 'string', 'max:500'],
            'summary_notes' => ['nullable', 'string', 'max:4000'],
            'is_locked' => ['sometimes', 'boolean'],
        ]);

        $kelasId = $unit->kelas_id;
        if (array_key_exists('classroom_id', $data)) {
            $kelasId = ! empty($data['classroom_id'])
                ? $this->ownedClassroom($request, (int) $data['classroom_id'])?->id
                : null;
        }

        $unit->update([
            'title' => isset($data['title']) ? trim($data['title']) : $unit->title,
            'subtitle' => array_key_exists('subtitle', $data)
                ? ($data['subtitle'] ? trim($data['subtitle']) : null)
                : $unit->subtitle,
            'grade' => isset($data['grade']) ? (int) $data['grade'] : $unit->grade,
            'semester' => isset($data['semester']) ? (int) $data['semester'] : $unit->semester,
            'level' => $data['level'] ?? $unit->level,
            'kelas_id' => $kelasId,
            'video_url' => array_key_exists('video_url', $data)
                ? ($data['video_url'] ? trim($data['video_url']) : null)
                : $unit->video_url,
            'summary_notes' => array_key_exists('summary_notes', $data)
                ? ($data['summary_notes'] ? trim($data['summary_notes']) : null)
                : $unit->summary_notes,
            'is_locked' => isset($data['is_locked']) ? (bool) $data['is_locked'] : $unit->is_locked,
        ]);

        return response()->json($unit->fresh()->load(['questions', 'materials']));
    }

    public function unitsDuplicate(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $unit = $this->ownedUnit($request, $id);
        if (! $unit) {
            return response()->json(['message' => 'Topik tidak ditemukan.'], 404);
        }

        $copy = DB::transaction(fn (): LpUnit => $this->cloneUnitForTeacher(
            $unit,
            $request->user()->id,
            mb_substr($unit->title.' (Salinan)', 0, 120)
        ));

        return response()->json([
            'message' => 'Topik berhasil diduplikat.',
            'unit' => $copy->load(['questions', 'materials']),
        ], 201);
    }

    public function unitsDestroy(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $unit = $this->ownedUnit($request, $id);
        if (! $unit) {
            return response()->json(['message' => 'Topik tidak ditemukan.'], 404);
        }

        $unit->delete();

        return response()->json(['message' => 'Topik beserta soalnya berhasil dihapus.']);
    }

    public function schoolUnitsIndex(Request $request): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        /** @var User $teacher */
        $teacher = $request->user();
        $colleagueIds = User::where('sekolah_id', $teacher->sekolah_id)
            ->where('role', 'guru')
            ->where('id', '!=', $teacher->id)
            ->pluck('id');

        $units = LpUnit::with(['owner:id,name'])
            ->withCount(['questions', 'materials'])
            ->whereIn('owner_id', $colleagueIds)
            ->where('is_locked', false)
            ->orderBy('grade')
            ->orderBy('title')
            ->get()
            ->map(fn (LpUnit $u): array => [
                'id' => $u->id,
                'grade' => $u->grade,
                'semester' => $u->semester ?? 1,
                'title' => $u->title,
                'subtitle' => $u->subtitle,
                'teacher_name' => $u->owner?->name ?? 'Guru Rekan',
                'questions_count' => $u->questions_count,
                'materials_count' => $u->materials_count,
            ])->values();

        return response()->json($units);
    }

    public function copySchoolUnit(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        /** @var User $teacher */
        $teacher = $request->user();
        $source = LpUnit::with(['owner:id,sekolah_id', 'questions', 'materials'])->find($id);

        if (
            ! $source
            || ! $source->owner
            || (int) $source->owner->sekolah_id !== (int) $teacher->sekolah_id
            || $source->is_locked
        ) {
            return response()->json(['message' => 'Topik rekan sekolah tidak ditemukan atau terkunci.'], 404);
        }

        $copy = DB::transaction(fn (): LpUnit => $this->cloneUnitForTeacher($source, $teacher->id));

        return response()->json([
            'message' => "Topik \"{$source->title}\" berhasil disalin ke bank topik Anda.",
            'unit' => $copy->load(['questions', 'materials']),
        ], 201);
    }

    public function materialsStore(Request $request, int $unitId): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $unit = $this->ownedUnit($request, $unitId);
        if (! $unit) {
            return response()->json(['message' => 'Topik tidak ditemukan.'], 404);
        }

        $data = $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'material_type' => ['required', 'string', 'in:note,link,pdf,video'],
            'content' => ['nullable', 'string', 'max:5000'],
            'file_url' => ['nullable', 'string', 'max:500'],
        ]);

        $material = LpUnitMaterial::create([
            'unit_id' => $unit->id,
            'title' => trim($data['title']),
            'material_type' => $data['material_type'],
            'content' => ! empty($data['content']) ? trim($data['content']) : null,
            'file_url' => ! empty($data['file_url']) ? trim($data['file_url']) : null,
            'sort_order' => LpUnitMaterial::where('unit_id', $unit->id)->count() + 1,
        ]);

        return response()->json($material, 201);
    }

    public function materialsDestroy(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $material = LpUnitMaterial::find($id);
        if (! $material || ! $this->ownedUnit($request, $material->unit_id)) {
            return response()->json(['message' => 'Materi tidak ditemukan.'], 404);
        }

        $material->delete();

        return response()->json(['message' => 'Materi berhasil dihapus.']);
    }

    /**
     * @param  array<int, string>  $rawOptions
     * @return array<int, string>
     */
    private function normalizeQuestionOptions(string $gameType, string $englishText, array $rawOptions): array
    {
        $cleaned = array_values(array_filter(array_map(
            fn ($item): string => trim((string) $item),
            $rawOptions
        ), fn (string $item): bool => $item !== ''));

        if ($gameType === 'sentence') {
            $sentenceWords = preg_split('/\s+/', trim($englishText)) ?: [];
            $merged = $sentenceWords;

            foreach ($cleaned as $extra) {
                $parts = preg_split('/[\s,]+/', $extra) ?: [];
                foreach ($parts as $word) {
                    $trimmedWord = trim($word);
                    if ($trimmedWord !== '' && ! in_array($trimmedWord, $merged, true)) {
                        $merged[] = $trimmedWord;
                    }
                }
            }

            return array_values($merged);
        }

        $unique = [trim($englishText)];

        foreach ($cleaned as $choice) {
            $alreadyExists = collect($unique)->contains(
                fn (string $existing): bool => mb_strtolower($existing) === mb_strtolower($choice)
            );
            if (! $alreadyExists) {
                $unique[] = $choice;
            }
        }

        $fallbacks = ['Book', 'Apple', 'Chair', 'School', 'Water'];
        foreach ($fallbacks as $fb) {
            if (count($unique) >= 4) {
                break;
            }
            if (! collect($unique)->contains(fn (string $e): bool => mb_strtolower($e) === mb_strtolower($fb))) {
                $unique[] = $fb;
            }
        }

        return array_slice($unique, 0, 4);
    }

    public function questionsStore(Request $request, int $unitId): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $unit = $this->ownedUnit($request, $unitId);
        if (! $unit) {
            return response()->json(['message' => 'Topik tidak ditemukan.'], 404);
        }

        $data = $request->validate([
            'game_type' => ['required', 'string', 'in:vocab,sentence'],
            'prompt_id' => ['required', 'string', 'max:255'],
            'english_text' => ['required', 'string', 'max:255'],
            'phonetic_hint' => ['nullable', 'string', 'max:255'],
            'options' => ['nullable', 'array'],
            'options.*' => ['nullable', 'string', 'max:100'],
            'illustration_key' => ['nullable', 'string', 'max:40'],
        ]);

        $englishText = trim(preg_replace('/\s+/', ' ', $data['english_text']) ?? $data['english_text']);
        $options = $this->normalizeQuestionOptions(
            $data['game_type'],
            $englishText,
            $data['options'] ?? []
        );

        $question = LpQuestion::create([
            'unit_id' => $unit->id,
            'game_type' => $data['game_type'],
            'prompt_id' => trim($data['prompt_id']),
            'english_text' => $englishText,
            'phonetic_hint' => ! empty($data['phonetic_hint']) ? trim($data['phonetic_hint']) : null,
            'options' => $options,
            'illustration_key' => $data['illustration_key'] ?? 'book',
            'sort_order' => LpQuestion::where('unit_id', $unit->id)->count() + 1,
        ]);

        return response()->json($question, 201);
    }

    public function questionsUpdate(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $question = LpQuestion::find($id);
        if (! $question || ! $this->ownedUnit($request, $question->unit_id)) {
            return response()->json(['message' => 'Soal tidak ditemukan.'], 404);
        }

        $data = $request->validate([
            'game_type' => ['sometimes', 'required', 'string', 'in:vocab,sentence'],
            'prompt_id' => ['sometimes', 'required', 'string', 'max:255'],
            'english_text' => ['sometimes', 'required', 'string', 'max:255'],
            'phonetic_hint' => ['nullable', 'string', 'max:255'],
            'options' => ['nullable', 'array'],
            'options.*' => ['nullable', 'string', 'max:100'],
            'illustration_key' => ['nullable', 'string', 'max:40'],
        ]);

        $gameType = $data['game_type'] ?? $question->game_type;
        $rawEnglish = $data['english_text'] ?? $question->english_text;
        $englishText = trim(preg_replace('/\s+/', ' ', $rawEnglish) ?? $rawEnglish);
        $options = array_key_exists('options', $data)
            ? $this->normalizeQuestionOptions($gameType, $englishText, $data['options'] ?? [])
            : $this->normalizeQuestionOptions($gameType, $englishText, $question->options ?? []);

        $question->update([
            'game_type' => $gameType,
            'prompt_id' => isset($data['prompt_id']) ? trim($data['prompt_id']) : $question->prompt_id,
            'english_text' => $englishText,
            'phonetic_hint' => array_key_exists('phonetic_hint', $data)
                ? ($data['phonetic_hint'] ? trim($data['phonetic_hint']) : null)
                : $question->phonetic_hint,
            'options' => $options,
            'illustration_key' => $data['illustration_key'] ?? $question->illustration_key,
        ]);

        return response()->json($question->fresh());
    }

    public function questionsDestroy(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $question = LpQuestion::find($id);
        if (! $question) {
            return response()->json(['message' => 'Soal tidak ditemukan.'], 404);
        }

        $unit = $this->ownedUnit($request, $question->unit_id);
        if (! $unit) {
            return response()->json(['message' => 'Anda tidak berhak menghapus soal ini.'], 403);
        }

        $question->delete();

        return response()->json(['message' => 'Soal berhasil dihapus.']);
    }

    public function studentsIndex(Request $request, int $classroomId): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $kelas = $this->ownedClassroom($request, $classroomId);
        if (! $kelas) {
            return response()->json(['message' => 'Kelas tidak ditemukan.'], 404);
        }

        $students = Murid::where('kelas_id', $kelas->id)
            ->orderByRaw('nomor_absen IS NULL, nomor_absen')
            ->orderBy('nama')
            ->get();

        $parentsByStudent = User::where('role', 'wali')
            ->whereIn('murid_id', $students->pluck('id'))
            ->get(['id', 'name', 'email', 'murid_id'])
            ->keyBy('murid_id');

        $sessionStats = LpGameSession::where('kelas_id', $kelas->id)
            ->whereNotNull('murid_id')
            ->selectRaw('murid_id, COUNT(*) as sessions_count, SUM(correct_count) as correct_sum, SUM(total_questions) as total_sum')
            ->groupBy('murid_id')
            ->get()
            ->keyBy('murid_id');

        $geStats = HasilSesi::where('kelas_id', $kelas->id)
            ->whereNotNull('murid_id')
            ->selectRaw('murid_id, COUNT(*) as sessions_count, SUM(jumlah_benar) as correct_sum, SUM(total_soal) as total_sum')
            ->groupBy('murid_id')
            ->get()
            ->keyBy('murid_id');

        $payload = $students->map(function (Murid $s) use ($parentsByStudent, $sessionStats, $geStats): array {
            $parent = $parentsByStudent->get($s->id);
            $stat = $sessionStats->get($s->id);
            $totalQ = $stat ? (int) $stat->total_sum : 0;
            $correctQ = $stat ? (int) $stat->correct_sum : 0;

            $geStat = $geStats->get($s->id);
            $geTotal = $geStat ? (int) $geStat->total_sum : 0;
            $geCorrect = $geStat ? (int) $geStat->correct_sum : 0;

            return [
                'id' => $s->id,
                'classroom_id' => $s->kelas_id,
                'name' => $s->nama,
                'roll_number' => $s->nomor_absen,
                'sessions_count' => $stat ? (int) $stat->sessions_count : 0,
                'accuracy' => $totalQ > 0 ? (int) round(($correctQ / $totalQ) * 100) : null,
                'gagahedu_sessions_count' => $geStat ? (int) $geStat->sessions_count : 0,
                'gagahedu_accuracy' => $geTotal > 0 ? (int) round(($geCorrect / $geTotal) * 100) : null,
                'parent' => $parent ? [
                    'id' => $parent->id,
                    'name' => $parent->name,
                    'email' => $parent->email,
                ] : null,
            ];
        })->values();

        return response()->json($payload);
    }

    public function studentsStore(Request $request, int $classroomId): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $kelas = $this->ownedClassroom($request, $classroomId);
        if (! $kelas) {
            return response()->json(['message' => 'Kelas tidak ditemukan.'], 404);
        }

        $data = $request->validate([
            'names_text' => ['required', 'string', 'max:3000'],
        ]);

        $lines = preg_split('/\r\n|\r|\n/', $data['names_text']) ?: [];
        $currentMaxRoll = (int) Murid::where('kelas_id', $kelas->id)->max('nomor_absen');
        $created = [];

        foreach ($lines as $line) {
            $cleanName = trim(preg_replace('/^\d+[\.\)\-\s]+/', '', trim($line)) ?? '');
            if ($cleanName === '') {
                continue;
            }

            $currentMaxRoll++;
            $created[] = Murid::create([
                'kelas_id' => $kelas->id,
                'nama' => mb_substr($cleanName, 0, 100),
                'nomor_absen' => $currentMaxRoll,
            ]);
        }

        if (empty($created)) {
            return response()->json(['message' => 'Masukkan minimal satu nama siswa.'], 422);
        }

        return response()->json([
            'message' => count($created).' siswa berhasil ditambahkan.',
            'created_count' => count($created),
        ], 201);
    }

    public function studentsUpdate(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $student = Murid::find($id);
        if (! $student || ! $this->ownedClassroom($request, $student->kelas_id)) {
            return response()->json(['message' => 'Siswa tidak ditemukan.'], 404);
        }

        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'roll_number' => ['nullable', 'integer', 'min:1', 'max:500'],
        ]);

        $student->update([
            'nama' => trim($data['name']),
            'nomor_absen' => $data['roll_number'] ?? null,
        ]);

        return response()->json(LinguaPlayMapper::formatStudent($student->fresh()));
    }

    public function studentsReorderRoll(Request $request, int $classroomId): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $kelas = $this->ownedClassroom($request, $classroomId);
        if (! $kelas) {
            return response()->json(['message' => 'Kelas tidak ditemukan.'], 404);
        }

        $students = Murid::where('kelas_id', $kelas->id)
            ->orderBy('nama')
            ->get();

        DB::transaction(function () use ($students): void {
            foreach ($students as $idx => $s) {
                $s->update(['nomor_absen' => $idx + 1]);
            }
        });

        return response()->json(['message' => 'Nomor absen siswa berhasil diurutkan sesuai abjad.']);
    }

    public function studentsDestroy(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $student = Murid::find($id);
        if (! $student || ! $this->ownedClassroom($request, $student->kelas_id)) {
            return response()->json(['message' => 'Siswa tidak ditemukan.'], 404);
        }

        User::where('role', 'wali')->where('murid_id', $student->id)->delete();
        $student->delete();

        return response()->json(['message' => 'Data siswa berhasil dihapus.']);
    }

    public function parentStore(Request $request, int $studentId): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $student = Murid::find($studentId);
        if (! $student || ! $this->ownedClassroom($request, $student->kelas_id)) {
            return response()->json(['message' => 'Siswa tidak ditemukan.'], 404);
        }

        if (User::where('role', 'wali')->where('murid_id', $student->id)->exists()) {
            return response()->json(['message' => 'Siswa ini sudah memiliki akun wali murid.'], 422);
        }

        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:100'],
            'email' => ['required', 'email', 'max:120', 'unique:users,email'],
            'password' => ['nullable', 'string', 'min:8', 'max:72'],
        ]);

        $plainPassword = ! empty($data['password']) ? $data['password'] : LinguaPlayMapper::generateTempPassword();

        $parent = User::create([
            'name' => ! empty($data['name']) ? trim($data['name']) : 'Wali '.$student->nama,
            'email' => strtolower(trim($data['email'])),
            'password' => Hash::make($plainPassword),
            'role' => 'wali',
            'sekolah_id' => $request->user()->sekolah_id,
            'murid_id' => $student->id,
        ]);

        return response()->json([
            'parent' => $parent->only(['id', 'name', 'email']),
            'student_name' => $student->nama,
            'temporary_password' => $plainPassword,
        ], 201);
    }

    public function parentsBulk(Request $request, int $classroomId): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $kelas = $this->ownedClassroom($request, $classroomId);
        if (! $kelas) {
            return response()->json(['message' => 'Kelas tidak ditemukan.'], 404);
        }

        $students = Murid::where('kelas_id', $kelas->id)->orderBy('nomor_absen')->get();
        $existingStudentIds = User::where('role', 'wali')
            ->whereIn('murid_id', $students->pluck('id'))
            ->pluck('murid_id')
            ->all();

        $credentials = [];

        foreach ($students as $student) {
            if (in_array($student->id, $existingStudentIds, true)) {
                continue;
            }

            $slug = Str::slug($student->nama) ?: 'siswa';
            $email = "wali.{$slug}.{$student->id}@gagahedu.id";
            $tempPassword = LinguaPlayMapper::generateTempPassword();

            User::create([
                'name' => 'Wali '.$student->nama,
                'email' => $email,
                'password' => Hash::make($tempPassword),
                'role' => 'wali',
                'sekolah_id' => $request->user()->sekolah_id,
                'murid_id' => $student->id,
            ]);

            $credentials[] = [
                'student_name' => $student->nama,
                'email' => $email,
                'temporary_password' => $tempPassword,
            ];
        }

        return response()->json([
            'message' => count($credentials) > 0
                ? count($credentials).' akun wali murid berhasil dibuat.'
                : 'Seluruh siswa di kelas ini sudah memiliki akun wali murid.',
            'credentials' => $credentials,
        ]);
    }

    public function parentResetPassword(Request $request, int $studentId): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $student = Murid::find($studentId);
        if (! $student || ! $this->ownedClassroom($request, $student->kelas_id)) {
            return response()->json(['message' => 'Siswa tidak ditemukan.'], 404);
        }

        $parent = User::where('role', 'wali')->where('murid_id', $student->id)->first();
        if (! $parent) {
            return response()->json(['message' => 'Akun wali murid belum dibuat.'], 404);
        }

        $tempPassword = LinguaPlayMapper::generateTempPassword();
        $parent->update([
            'password' => Hash::make($tempPassword),
        ]);
        $parent->tokens()->delete();

        return response()->json([
            'name' => $parent->name,
            'email' => $parent->email,
            'temporary_password' => $tempPassword,
        ]);
    }

    public function parentDestroy(Request $request, int $studentId): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $student = Murid::find($studentId);
        if (! $student || ! $this->ownedClassroom($request, $student->kelas_id)) {
            return response()->json(['message' => 'Siswa tidak ditemukan.'], 404);
        }

        User::where('role', 'wali')->where('murid_id', $student->id)->delete();

        return response()->json(['message' => 'Akses wali murid berhasil dicabut.']);
    }

    public function sessionsReassign(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $session = LpGameSession::find($id);
        if (! $session || ! $this->ownedClassroom($request, $session->kelas_id)) {
            return response()->json(['message' => 'Riwayat sesi tidak ditemukan.'], 404);
        }

        $data = $request->validate([
            'student_id' => ['nullable', 'integer'],
        ]);

        $studentId = null;
        if (! empty($data['student_id'])) {
            $student = Murid::where('id', $data['student_id'])
                ->where('kelas_id', $session->kelas_id)
                ->first();
            if (! $student) {
                return response()->json(['message' => 'Siswa bukan anggota kelas sesi ini.'], 422);
            }
            $studentId = $student->id;
        }

        $session->update(['murid_id' => $studentId]);

        return response()->json(['message' => 'Kepemilikan siswa pada sesi berhasil diperbarui.']);
    }

    public function sessionsDestroy(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $session = LpGameSession::find($id);
        if (! $session || ! $this->ownedClassroom($request, $session->kelas_id)) {
            return response()->json(['message' => 'Riwayat sesi tidak ditemukan.'], 404);
        }

        $session->delete();

        return response()->json(['message' => 'Riwayat sesi berhasil dihapus.']);
    }

    public function attendancesIndex(Request $request, int $classroomId): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $kelas = $this->ownedClassroom($request, $classroomId);
        if (! $kelas) {
            return response()->json(['message' => 'Kelas tidak ditemukan.'], 404);
        }

        $date = $request->query('date', now()->toDateString());
        $month = $request->query('month', substr((string) $date, 0, 7));

        $students = Murid::where('kelas_id', $kelas->id)
            ->orderByRaw('nomor_absen IS NULL, nomor_absen')
            ->orderBy('nama')
            ->get(['id', 'nama', 'nomor_absen']);

        $dailyMap = Absensi::where('kelas_id', $kelas->id)
            ->whereDate('tanggal', $date)
            ->get()
            ->keyBy('murid_id');

        $monthStart = "{$month}-01";
        $monthEnd = date('Y-m-t', strtotime($monthStart));

        $monthlyRows = Absensi::where('kelas_id', $kelas->id)
            ->whereBetween('tanggal', [$monthStart, $monthEnd])
            ->get();

        $monthlyByStudent = $monthlyRows->groupBy('murid_id');

        $records = $students->map(function (Murid $s) use ($dailyMap, $monthlyByStudent): array {
            $today = $dailyMap->get($s->id);
            $mGroup = $monthlyByStudent->get($s->id, collect());
            $hadir = $mGroup->where('status', 'hadir')->count();
            $izin = $mGroup->where('status', 'izin')->count();
            $sakit = $mGroup->where('status', 'sakit')->count();
            $alpa = $mGroup->where('status', 'alpa')->count();
            $totalDays = $hadir + $izin + $sakit + $alpa;

            return [
                'student_id' => $s->id,
                'name' => $s->nama,
                'roll_number' => $s->nomor_absen,
                'status' => $today?->status ?? 'hadir',
                'recorded' => $today !== null,
                'note' => '',
                'monthly' => [
                    'hadir' => $hadir,
                    'izin' => $izin,
                    'sakit' => $sakit,
                    'alpa' => $alpa,
                    'total' => $totalDays,
                    'rate' => $totalDays > 0 ? (int) round(($hadir / $totalDays) * 100) : null,
                ],
            ];
        })->values();

        return response()->json([
            'date' => $date,
            'month' => $month,
            'recorded_count' => $dailyMap->count(),
            'records' => $records,
        ]);
    }

    public function attendancesStore(Request $request, int $classroomId): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $kelas = $this->ownedClassroom($request, $classroomId);
        if (! $kelas) {
            return response()->json(['message' => 'Kelas tidak ditemukan.'], 404);
        }

        $data = $request->validate([
            'date' => ['required', 'date'],
            'entries' => ['required', 'array', 'min:1'],
            'entries.*.student_id' => ['required', 'integer'],
            'entries.*.status' => ['required', 'string', 'in:hadir,izin,sakit,alpa'],
            'entries.*.note' => ['nullable', 'string', 'max:160'],
        ]);

        $validIds = Murid::where('kelas_id', $kelas->id)
            ->pluck('id')
            ->all();

        $savedCount = 0;

        DB::transaction(function () use ($kelas, $data, $validIds, &$savedCount): void {
            foreach ($data['entries'] as $entry) {
                $sid = (int) $entry['student_id'];
                if (! in_array($sid, $validIds, true)) {
                    continue;
                }

                Absensi::updateOrCreate(
                    [
                        'kelas_id' => $kelas->id,
                        'murid_id' => $sid,
                        'tanggal' => $data['date'],
                    ],
                    [
                        'status' => $entry['status'],
                    ]
                );
                $savedCount++;
            }
        });

        return response()->json([
            'message' => "Absensi tanggal {$data['date']} berhasil disimpan ({$savedCount} siswa).",
            'saved_count' => $savedCount,
        ]);
    }

    public function backupExport(Request $request): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        /** @var User $teacher */
        $teacher = $request->user();

        $classrooms = Kelas::where('guru_id', $teacher->id)
            ->orderBy('id')
            ->get()
            ->map(function (Kelas $c): array {
                $students = Murid::where('kelas_id', $c->id)
                    ->orderByRaw('nomor_absen IS NULL, nomor_absen')
                    ->get(['nama', 'nomor_absen'])
                    ->map(fn (Murid $m): array => [
                        'name' => $m->nama,
                        'roll_number' => $m->nomor_absen,
                    ])
                    ->values();

                return [
                    'name' => $c->nama_kelas,
                    'grade' => $c->tingkat,
                    'is_active' => (bool) $c->aktif,
                    'students' => $students,
                ];
            })->values();

        $units = LpUnit::where('owner_id', $teacher->id)
            ->with(['questions', 'materials'])
            ->orderBy('grade')
            ->orderBy('sort_order')
            ->get()
            ->map(fn (LpUnit $u): array => [
                'grade' => $u->grade,
                'semester' => $u->semester ?? 1,
                'level' => $u->level ?? 'basic',
                'title' => $u->title,
                'subtitle' => $u->subtitle,
                'theme_color' => $u->theme_color,
                'icon_key' => $u->icon_key,
                'video_url' => $u->video_url,
                'summary_notes' => $u->summary_notes,
                'is_locked' => $u->is_locked,
                'questions' => $u->questions->map(fn (LpQuestion $q): array => [
                    'game_type' => $q->game_type,
                    'prompt_id' => $q->prompt_id,
                    'english_text' => $q->english_text,
                    'phonetic_hint' => $q->phonetic_hint,
                    'options' => $q->options,
                    'illustration_key' => $q->illustration_key,
                    'sort_order' => $q->sort_order,
                ])->values(),
                'materials' => $u->materials->map(fn (LpUnitMaterial $m): array => [
                    'title' => $m->title,
                    'material_type' => $m->material_type,
                    'content' => $m->content,
                    'file_url' => $m->file_url,
                    'sort_order' => $m->sort_order,
                ])->values(),
            ])->values();

        return response()->json([
            'app' => 'LinguaPlay',
            'version' => 2,
            'exported_at' => now()->toIso8601String(),
            'teacher' => [
                'name' => $teacher->name,
                'email' => $teacher->email,
            ],
            'classrooms' => $classrooms,
            'units' => $units,
        ]);
    }

    public function backupRestore(Request $request): JsonResponse
    {
        if ($denied = $this->authorizeTeacher($request)) {
            return $denied;
        }

        $data = $request->validate([
            'units' => ['nullable', 'array', 'max:100'],
            'units.*.title' => ['required_with:units', 'string', 'max:120'],
            'units.*.grade' => ['required_with:units', 'integer', 'min:1', 'max:6'],
            'units.*.semester' => ['nullable', 'integer', 'min:1', 'max:2'],
            'units.*.level' => ['nullable', 'string', 'max:20'],
            'units.*.subtitle' => ['nullable', 'string', 'max:160'],
            'units.*.theme_color' => ['nullable', 'string', 'max:20'],
            'units.*.icon_key' => ['nullable', 'string', 'max:30'],
            'units.*.video_url' => ['nullable', 'string', 'max:500'],
            'units.*.summary_notes' => ['nullable', 'string', 'max:4000'],
            'units.*.questions' => ['nullable', 'array'],
            'units.*.materials' => ['nullable', 'array'],
            'classrooms' => ['nullable', 'array', 'max:50'],
            'classrooms.*.name' => ['required_with:classrooms', 'string', 'max:100'],
            'classrooms.*.grade' => ['nullable', 'integer', 'min:1', 'max:6'],
            'classrooms.*.students' => ['nullable', 'array'],
        ]);

        /** @var User $teacher */
        $teacher = $request->user();
        $restoredUnits = 0;
        $restoredClassrooms = 0;

        DB::transaction(function () use ($data, $teacher, &$restoredUnits, &$restoredClassrooms): void {
            foreach (($data['classrooms'] ?? []) as $cData) {
                $existsClass = Kelas::where('guru_id', $teacher->id)
                    ->where('nama_kelas', trim($cData['name']))
                    ->first();

                if (! $existsClass) {
                    $existsClass = Kelas::create([
                        'guru_id' => $teacher->id,
                        'nama_kelas' => trim($cData['name']),
                        'tingkat' => $cData['grade'] ?? null,
                        'kode_kelas' => LinguaPlayMapper::generateUniqueClassCode(),
                        'aktif' => true,
                    ]);
                    $restoredClassrooms++;
                }

                foreach (($cData['students'] ?? []) as $sIdx => $sData) {
                    $sName = trim((string) ($sData['name'] ?? ''));
                    if ($sName === '') {
                        continue;
                    }
                    Murid::firstOrCreate(
                        ['kelas_id' => $existsClass->id, 'nama' => mb_substr($sName, 0, 100)],
                        ['nomor_absen' => $sData['roll_number'] ?? ($sIdx + 1)]
                    );
                }
            }

            foreach (($data['units'] ?? []) as $uData) {
                $existsUnit = LpUnit::where('owner_id', $teacher->id)
                    ->where('grade', (int) $uData['grade'])
                    ->where('title', trim($uData['title']))
                    ->exists();

                if ($existsUnit) {
                    continue;
                }

                $unit = LpUnit::create([
                    'owner_id' => $teacher->id,
                    'kelas_id' => null,
                    'grade' => (int) $uData['grade'],
                    'semester' => (int) ($uData['semester'] ?? 1),
                    'level' => in_array(($uData['level'] ?? 'basic'), ['basic', 'intermediate', 'advanced'], true)
                        ? $uData['level']
                        : 'basic',
                    'title' => trim($uData['title']),
                    'subtitle' => ! empty($uData['subtitle']) ? trim($uData['subtitle']) : null,
                    'theme_color' => $uData['theme_color'] ?? '#16263E',
                    'icon_key' => $uData['icon_key'] ?? 'book',
                    'video_url' => ! empty($uData['video_url']) ? trim($uData['video_url']) : null,
                    'summary_notes' => ! empty($uData['summary_notes']) ? trim($uData['summary_notes']) : null,
                    'sort_order' => LpUnit::where('owner_id', $teacher->id)->count() + 1,
                    'is_locked' => false,
                ]);

                foreach (($uData['questions'] ?? []) as $qIdx => $qData) {
                    $gType = in_array(($qData['game_type'] ?? 'vocab'), ['vocab', 'sentence'], true)
                        ? $qData['game_type']
                        : 'vocab';
                    $en = trim((string) ($qData['english_text'] ?? ''));
                    $prompt = trim((string) ($qData['prompt_id'] ?? ''));
                    if ($en === '' || $prompt === '') {
                        continue;
                    }

                    LpQuestion::create([
                        'unit_id' => $unit->id,
                        'game_type' => $gType,
                        'prompt_id' => mb_substr($prompt, 0, 255),
                        'english_text' => mb_substr($en, 0, 255),
                        'phonetic_hint' => ! empty($qData['phonetic_hint'])
                            ? mb_substr(trim((string) $qData['phonetic_hint']), 0, 255)
                            : null,
                        'options' => $this->normalizeQuestionOptions(
                            $gType,
                            $en,
                            is_array($qData['options'] ?? null) ? $qData['options'] : []
                        ),
                        'illustration_key' => $qData['illustration_key'] ?? 'book',
                        'sort_order' => $qIdx + 1,
                    ]);
                }

                foreach (($uData['materials'] ?? []) as $mIdx => $mData) {
                    $mTitle = trim((string) ($mData['title'] ?? ''));
                    if ($mTitle === '') {
                        continue;
                    }
                    LpUnitMaterial::create([
                        'unit_id' => $unit->id,
                        'title' => mb_substr($mTitle, 0, 160),
                        'material_type' => in_array(($mData['material_type'] ?? 'note'), ['note', 'link', 'pdf', 'video'], true)
                            ? $mData['material_type']
                            : 'note',
                        'content' => ! empty($mData['content']) ? trim($mData['content']) : null,
                        'file_url' => ! empty($mData['file_url']) ? trim($mData['file_url']) : null,
                        'sort_order' => $mIdx + 1,
                    ]);
                }

                $restoredUnits++;
            }
        });

        return response()->json([
            'message' => "Pemulihan selesai: {$restoredUnits} topik baru dan {$restoredClassrooms} kelas baru ditambahkan.",
            'restored_units' => $restoredUnits,
            'restored_classrooms' => $restoredClassrooms,
        ]);
    }
}
