<?php

namespace App\Http\Controllers\LinguaPlay;

use App\Http\Controllers\Controller;
use App\Models\Bab;
use App\Models\Kelas;
use App\Models\LpUnit;
use App\Models\Murid;
use App\Models\Sekolah;
use App\Models\Soal;
use App\Models\User;
use App\Support\LinguaPlayMapper;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class AdminController extends Controller
{
    private function authorizeAdmin(Request $request): ?JsonResponse
    {
        $user = $request->user();
        if (! $user || $user->role !== 'admin') {
            return response()->json(['message' => 'Akses khusus Admin Platform.'], 403);
        }

        return null;
    }

    /**
     * @return array<string, mixed>
     */
    private function formatSchool(Sekolah $sekolah): array
    {
        $teacherIds = User::where('role', 'guru')
            ->where('sekolah_id', $sekolah->id)
            ->pluck('id');

        $classroomIds = Kelas::whereIn('guru_id', $teacherIds)->pluck('id');
        $account = User::where('role', 'sekolah')->where('sekolah_id', $sekolah->id)->first();

        return [
            'id' => $sekolah->id,
            'name' => $sekolah->nama,
            'subscription_status' => LinguaPlayMapper::toLpSubscriptionStatus($sekolah->status_langganan),
            'subscription_until' => $sekolah->langganan_sampai?->format('Y-m-d'),
            'is_active' => LinguaPlayMapper::hasActiveSubscription($sekolah),
            'created_at' => $sekolah->created_at?->format('Y-m-d'),
            'account_name' => $account?->name,
            'account_email' => $account?->email,
            'teachers_count' => $teacherIds->count(),
            'classrooms_count' => $classroomIds->count(),
            'students_count' => Murid::whereIn('kelas_id', $classroomIds)->count(),
        ];
    }

    public function schoolsIndex(Request $request): JsonResponse
    {
        if ($denied = $this->authorizeAdmin($request)) {
            return $denied;
        }

        $schools = Sekolah::orderBy('nama')
            ->get()
            ->map(fn (Sekolah $sekolah): array => $this->formatSchool($sekolah));

        return response()->json($schools);
    }

    public function schoolsStore(Request $request): JsonResponse
    {
        if ($denied = $this->authorizeAdmin($request)) {
            return $denied;
        }

        $data = $request->validate([
            'school_name' => ['required', 'string', 'max:120'],
            'operator_name' => ['required', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:120', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'max:72'],
        ]);

        $sekolah = DB::transaction(function () use ($data): Sekolah {
            $created = Sekolah::create([
                'nama' => trim($data['school_name']),
                'status_langganan' => 'belum',
                'langganan_sampai' => null,
            ]);

            User::create([
                'name' => trim($data['operator_name']),
                'email' => strtolower(trim($data['email'])),
                'password' => Hash::make($data['password']),
                'role' => 'sekolah',
                'sekolah_id' => $created->id,
            ]);

            return $created;
        });

        return response()->json($this->formatSchool($sekolah), 201);
    }

    public function schoolsUpdate(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeAdmin($request)) {
            return $denied;
        }

        $sekolah = Sekolah::find($id);
        if (! $sekolah) {
            return response()->json(['message' => 'Sekolah tidak ditemukan.'], 404);
        }

        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'subscription_status' => ['required', 'string', 'in:inactive,active,expired,belum,aktif,habis'],
            'subscription_until' => ['nullable', 'date'],
        ]);

        $sekolah->update([
            'nama' => isset($data['name']) ? trim($data['name']) : $sekolah->nama,
            'status_langganan' => LinguaPlayMapper::toGagahEduSubscriptionStatus($data['subscription_status']),
            'langganan_sampai' => $data['subscription_until'] ?? null,
        ]);

        return response()->json($this->formatSchool($sekolah->fresh()));
    }

    public function schoolsResetPassword(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeAdmin($request)) {
            return $denied;
        }

        $account = User::where('role', 'sekolah')->where('sekolah_id', $id)->first();
        if (! $account) {
            return response()->json(['message' => 'Akun operator sekolah tidak ditemukan.'], 404);
        }

        $tempPassword = LinguaPlayMapper::generateTempPassword();
        $account->update([
            'password' => Hash::make($tempPassword),
        ]);
        $account->tokens()->delete();

        return response()->json([
            'name' => $account->name,
            'email' => $account->email,
            'temporary_password' => $tempPassword,
        ]);
    }

    public function schoolsDestroy(Request $request, int $id): JsonResponse
    {
        if ($denied = $this->authorizeAdmin($request)) {
            return $denied;
        }

        $sekolah = Sekolah::find($id);
        if (! $sekolah) {
            return response()->json(['message' => 'Sekolah tidak ditemukan.'], 404);
        }

        if ($sekolah->status_langganan !== 'belum') {
            return response()->json([
                'message' => 'Hanya sekolah yang belum pernah diaktifkan yang dapat dihapus.',
            ], 422);
        }

        DB::transaction(function () use ($sekolah): void {
            $guruIds = User::where('role', 'guru')->where('sekolah_id', $sekolah->id)->pluck('id');
            $babIds = Bab::whereIn('pemilik_id', $guruIds)->pluck('id');
            Soal::whereIn('bab_id', $babIds)->delete();
            Bab::whereIn('id', $babIds)->delete();
            LpUnit::whereIn('owner_id', $guruIds)->delete();
            Kelas::whereIn('guru_id', $guruIds)->delete();
            User::where('sekolah_id', $sekolah->id)->delete();
            $sekolah->delete();
        });

        return response()->json(['message' => 'Sekolah berhasil dihapus.']);
    }
}
