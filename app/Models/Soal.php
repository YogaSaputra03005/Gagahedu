<?php
// REKONSTRUKSI untuk paket lokal Yoga (2026-12-11): berkas asli tidak ada
// di workspace Afif; ditulis ulang dari pemakaian di controller/frontend.
// Kalau Yoga/Afif punya berkas aslinya dari server, pakai yang asli.

namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class Soal extends Model {
    protected $table = 'soal';
    protected $fillable = ['bab_id','kelas','pertanyaan','media','gambar','pilihan','jawaban_benar'];
    protected function casts(): array { return ['pilihan'=>'array','kelas'=>'integer']; }
    public function bab() { return $this->belongsTo(Bab::class); }
}
