<?php

namespace App\Http\Controllers\LinguaPlay;

use App\Http\Controllers\Controller;
use App\Models\Sekolah;
use App\Models\User;
use App\Support\LinguaPlayMapper;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AuthController extends Controller
{
    /**
     * @return array<string, mixed>
     */
    private function formatAuthPayload(?User $user, ?string $token = null): array
    {
        if (! $user) {
            return [
                'authenticated' => false,
                'user' => null,
                'school' => null,
            ];
        }

        $sekolah = $user->sekolah_id ? Sekolah::find($user->sekolah_id) : null;

        $payload = [
            'authenticated' => true,
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => LinguaPlayMapper::toLpRole($user->role),
                'gagahedu_role' => $user->role,
                'school_id' => $user->sekolah_id,
                'student_id' => $user->murid_id,
            ],
            'school' => LinguaPlayMapper::formatSchool($sekolah),
        ];

        if ($token !== null) {
            $payload['token'] = $token;
        }

        return $payload;
    }

    public function me(Request $request): JsonResponse
    {
        /** @var User|null $user */
        $user = $request->user('sanctum');

        return response()->json($this->formatAuthPayload($user));
    }

    public function login(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('email', strtolower(trim($credentials['email'])))->first();

        if (! $user || ! Hash::check($credentials['password'], $user->password)) {
            return response()->json([
                'message' => 'Email atau kata sandi salah.',
            ], 401);
        }

        $token = $user->createToken('gagahedu')->plainTextToken;

        return response()->json($this->formatAuthPayload($user, $token));
    }

    public function logout(Request $request): JsonResponse
    {
        /** @var User|null $user */
        $user = $request->user();
        $user?->currentAccessToken()?->delete();

        return response()->json([
            'message' => 'Berhasil keluar dari akun.',
        ]);
    }

    public function updateProfile(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
        ]);

        $user->update([
            'name' => trim($data['name']),
        ]);

        return response()->json([
            'message' => 'Nama profil berhasil diperbarui.',
        ] + $this->formatAuthPayload($user->fresh()));
    }

    public function updatePassword(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'new_password' => ['required', 'string', 'min:8', 'max:72', 'confirmed'],
        ]);

        if (! Hash::check($data['current_password'], $user->password)) {
            return response()->json([
                'message' => 'Kata sandi saat ini tidak cocok.',
            ], 422);
        }

        $user->update([
            'password' => Hash::make($data['new_password']),
        ]);

        return response()->json([
            'message' => 'Kata sandi berhasil diperbarui.',
        ]);
    }
}
