<?php

namespace App\Http\Controllers\LinguaPlay;

use App\Http\Controllers\Controller;
use App\Models\Bab;
use App\Models\HasilSesi;
use App\Models\Kelas;
use App\Models\LpGameSession;
use App\Models\LpQuestion;
use App\Models\LpUnit;
use App\Models\LpUnitMaterial;
use App\Models\Murid;
use App\Models\Sekolah;
use App\Models\Soal;
use App\Models\User;
use App\Support\LinguaPlayMapper;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class SchoolController extends Controller
{
    private function currentSchool(Request $request): ?Sekolah
    {
        $user = $request->user();
        if (! $user || $user->role !== 'sekolah' || ! $user->sekolah_id) {
            return null;
        }

        return Sekolah::find($user->sekolah_id);
    }

    public function overview(Request $request): JsonResponse
    {
        $sekolah = $this->currentSchool($request);
        if (! $sekolah) {
            return response()->json(['message' => 'Akses khusus Akun Sekolah.'], 403);
        }

        $teachers = User::where('sekolah_id', $sekolah->id)
            ->where('role', 'guru')
            ->orderBy('name')
            ->get();

        $teacherIds = $teachers->pluck('id');
        $classrooms = Kelas::whereIn('guru_id', $teacherIds)
            ->orderByRaw('tingkat IS NULL, tingkat')
            ->orderBy('nama_kelas')
            ->get();

        $classroomIds = $classrooms->pluck('id');
        $studentsByClass = Murid::whereIn('kelas_id', $classroomIds)
            ->orderByRaw('nomor_absen IS NULL, nomor_absen')
            ->orderBy('nama')
            ->get(['id', 'kelas_id', 'nama', 'nomor_absen'])
            ->groupBy('kelas_id');

        $totalCorrect = (int) LpGameSession::whereIn('kelas_id', $classroomIds)->sum('correct_count');
        $totalQuestions = (int) LpGameSession::whereIn('kelas_id', $classroomIds)->sum('total_questions');

        $geCorrect = (int) HasilSesi::whereIn('kelas_id', $classroomIds)->sum('jumlah_benar');
        $geTotal = (int) HasilSesi::whereIn('kelas_id', $classroomIds)->sum('total_soal');

        $perTeacher = $teachers->map(function (User $teacher) use ($classrooms): array {
            $tClasses = $classrooms->where('guru_id', $teacher->id)->values();
            $tClassIds = $tClasses->pluck('id');

            return [
                'id' => $teacher->id,
                'name' => $teacher->name,
                'email' => $teacher->email,
                'classrooms' => $tClasses->map(fn (Kelas $k): array => LinguaPlayMapper::formatClassroom($k))->values(),
                'classrooms_count' => $tClassIds->count(),
                'students_count' => Murid::whereIn('kelas_id', $tClassIds)->count(),
                'units_count' => LpUnit::where('owner_id', $teacher->id)->count(),
                'sessions_count' => LpGameSession::whereIn('kelas_id', $tClassIds)->count(),
                'gagahedu_sessions_count' => HasilSesi::whereIn('kelas_id', $tClassIds)->count(),
            ];
        })->values();

        $teachersById = $teachers->keyBy('id');

        $perClassroom = $classrooms->map(function (Kelas $kelas) use ($teachersById, $studentsByClass): array {
            $teacher = $teachersById->get($kelas->guru_id);
            $students = $studentsByClass->get($kelas->id, collect());
            $cCorrect = (int) LpGameSession::where('kelas_id', $kelas->id)->sum('correct_count');
            $cTotal = (int) LpGameSession::where('kelas_id', $kelas->id)->sum('total_questions');
            $gCorrect = (int) HasilSesi::where('kelas_id', $kelas->id)->sum('jumlah_benar');
            $gTotal = (int) HasilSesi::where('kelas_id', $kelas->id)->sum('total_soal');

            return [
                'id' => $kelas->id,
                'name' => $kelas->nama_kelas,
                'grade' => $kelas->tingkat,
                'class_code' => $kelas->kode_kelas,
                'is_active' => (bool) $kelas->aktif,
                'teacher_name' => $teacher?->name,
                'students_count' => $students->count(),
                'sessions_count' => LpGameSession::where('kelas_id', $kelas->id)->count(),
                'accuracy' => $cTotal > 0 ? (int) round(($cCorrect / $cTotal) * 100) : null,
                'gagahedu_sessions_count' => HasilSesi::where('kelas_id', $kelas->id)->count(),
                'gagahedu_accuracy' => $gTotal > 0 ? (int) round(($gCorrect / $gTotal) * 100) : null,
                'students' => $students->map(fn (Murid $m): array => LinguaPlayMapper::formatStudent($m))->values(),
            ];
        })->values();

        $sevenDays = [];
        for ($i = 6; $i >= 0; $i--) {
            $date = now()->subDays($i)->toDateString();
            $sevenDays[] = [
                'date' => $date,
                'label' => now()->subDays($i)->format('d M'),
                'sessions' => LpGameSession::whereIn('kelas_id', $classroomIds)
                    ->whereDate('created_at', $date)
                    ->count(),
            ];
        }

        return response()->json([
            'scoring_mode' => 'separate_per_game',
            'school' => LinguaPlayMapper::formatSchool($sekolah),
            'stats' => [
                'teachers' => $teacherIds->count(),
                'classrooms' => $classroomIds->count(),
                'students' => Murid::whereIn('kelas_id', $classroomIds)->count(),
                'units' => LpUnit::whereIn('owner_id', $teacherIds)->count(),
                'sessions' => LpGameSession::whereIn('kelas_id', $classroomIds)->count(),
                'sessions_this_month' => LpGameSession::whereIn('kelas_id', $classroomIds)
                    ->where('created_at', '>=', now()->startOfMonth())
                    ->count(),
                'accuracy' => $totalQuestions > 0 ? (int) round(($totalCorrect / $totalQuestions) * 100) : null,
                'gagahedu_sessions' => HasilSesi::whereIn('kelas_id', $classroomIds)->count(),
                'gagahedu_accuracy' => $geTotal > 0 ? (int) round(($geCorrect / $geTotal) * 100) : null,
            ],
            'seven_days' => $sevenDays,
            'teachers' => $perTeacher,
            'classrooms' => $perClassroom,
        ]);
    }

    public function teachersStore(Request $request): JsonResponse
    {
        $sekolah = $this->currentSchool($request);
        if (! $sekolah) {
            return response()->json(['message' => 'Akses khusus Akun Sekolah.'], 403);
        }

        if (! LinguaPlayMapper::hasActiveSubscription($sekolah)) {
            return response()->json(['message' => 'Langganan sekolah belum aktif.'], 403);
        }

        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'email' => ['required', 'email', 'max:120', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'max:72'],
            'classroom_name' => ['nullable', 'string', 'max:100'],
            'grade' => ['nullable', 'integer', 'min:1', 'max:6'],
        ]);

        $result = DB::transaction(function () use ($sekolah, $data): array {
            $teacher = User::create([
                'name' => trim($data['name']),
                'email' => strtolower(trim($data['email'])),
                'password' => Hash::make($data['password']),
                'role' => 'guru',
                'sekolah_id' => $sekolah->id,
            ]);

            $grade = $data['grade'] ?? 4;

            $kelas = Kelas::create([
                'guru_id' => $teacher->id,
                'nama_kelas' => ! empty($data['classroom_name']) ? trim($data['classroom_name']) : "Kelas {$grade} English",
                'tingkat' => $grade,
                'kode_kelas' => LinguaPlayMapper::generateUniqueClassCode(),
                'aktif' => true,
            ]);

            $templates = LpUnit::whereNull('owner_id')
                ->where('grade', $grade)
                ->with(['questions', 'materials'])
                ->get();

            foreach ($templates as $source) {
                $copy = LpUnit::create([
                    'owner_id' => $teacher->id,
                    'kelas_id' => null,
                    'grade' => $source->grade,
                    'semester' => $source->semester ?? 1,
                    'level' => $source->level ?? 'basic',
                    'title' => $source->title,
                    'subtitle' => $source->subtitle,
                    'theme_color' => $source->theme_color,
                    'icon_key' => $source->icon_key,
                    'video_url' => $source->video_url,
                    'summary_notes' => $source->summary_notes,
                    'sort_order' => $source->sort_order,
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
            }

            return [
                'teacher' => $teacher->only(['id', 'name', 'email']),
                'classroom' => LinguaPlayMapper::formatClassroom($kelas),
            ];
        });

        return response()->json($result, 201);
    }

    public function teachersResetPassword(Request $request, int $id): JsonResponse
    {
        $sekolah = $this->currentSchool($request);
        if (! $sekolah) {
            return response()->json(['message' => 'Akses khusus Akun Sekolah.'], 403);
        }

        $teacher = User::where('id', $id)
            ->where('role', 'guru')
            ->where('sekolah_id', $sekolah->id)
            ->first();

        if (! $teacher) {
            return response()->json(['message' => 'Guru tidak ditemukan.'], 404);
        }

        $tempPassword = LinguaPlayMapper::generateTempPassword();
        $teacher->update([
            'password' => Hash::make($tempPassword),
        ]);
        $teacher->tokens()->delete();

        return response()->json([
            'name' => $teacher->name,
            'email' => $teacher->email,
            'temporary_password' => $tempPassword,
        ]);
    }

    public function teachersDestroy(Request $request, int $id): JsonResponse
    {
        $sekolah = $this->currentSchool($request);
        if (! $sekolah) {
            return response()->json(['message' => 'Akses khusus Akun Sekolah.'], 403);
        }

        $teacher = User::where('id', $id)
            ->where('role', 'guru')
            ->where('sekolah_id', $sekolah->id)
            ->first();

        if (! $teacher) {
            return response()->json(['message' => 'Guru tidak ditemukan.'], 404);
        }

        DB::transaction(function () use ($teacher): void {
            $classroomIds = Kelas::where('guru_id', $teacher->id)->pluck('id');
            $studentIds = Murid::whereIn('kelas_id', $classroomIds)->pluck('id');
            User::where('role', 'wali')->whereIn('murid_id', $studentIds)->delete();
            $babIds = Bab::where('pemilik_id', $teacher->id)->pluck('id');
            Soal::whereIn('bab_id', $babIds)->delete();
            Bab::whereIn('id', $babIds)->delete();
            LpUnit::where('owner_id', $teacher->id)->delete();
            $teacher->delete();
        });

        return response()->json(['message' => 'Akun guru berhasil dihapus.']);
    }
}
