<?php
// REKONSTRUKSI untuk paket lokal Yoga (2026-12-11): berkas asli tidak ada
// di workspace Afif; ditulis ulang dari pemakaian di controller/frontend.
// Kalau Yoga/Afif punya berkas aslinya dari server, pakai yang asli.

namespace App\Http\Controllers;
use App\Models\Sekolah;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
class AuthController extends Controller {
    private function bentuk($user): array {
        $sekolah = $user->sekolah_id ? Sekolah::find($user->sekolah_id) : null;
        return ['user'=>['id'=>$user->id,'name'=>$user->name,'email'=>$user->email,'role'=>$user->role,'sekolah_id'=>$user->sekolah_id],
          'sekolah'=>$sekolah ? ['id'=>$sekolah->id,'nama'=>$sekolah->nama,'status_langganan'=>$sekolah->status_langganan,
            'langganan_sampai'=>optional($sekolah->langganan_sampai)->format('Y-m-d')] : null];
    }
    public function login(Request $request) {
        $data = $request->validate(['email'=>['required','email'],'password'=>['required','string']]);
        $user = \App\Models\User::where('email',$data['email'])->first();
        if (!$user || !Hash::check($data['password'],$user->password))
            return response()->json(['pesan'=>'Email atau kata sandi salah.'],401);
        return response()->json($this->bentuk($user) + ['token'=>$user->createToken('gagahedu')->plainTextToken]);
    }
    public function saya(Request $request) { return response()->json($this->bentuk($request->user())); }
    public function logout(Request $request) { $request->user()->currentAccessToken()?->delete();
        return response()->json(['pesan'=>'Sampai jumpa.']); }
}
