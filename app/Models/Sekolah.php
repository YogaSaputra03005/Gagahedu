<?php
// REKONSTRUKSI untuk paket lokal Yoga (2026-12-11): berkas asli tidak ada
// di workspace Afif; ditulis ulang dari pemakaian di controller/frontend.
// Kalau Yoga/Afif punya berkas aslinya dari server, pakai yang asli.

namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class Sekolah extends Model {
    protected $table = 'sekolah';
    protected $fillable = ['nama','status_langganan','langganan_sampai'];
    protected function casts(): array { return ['langganan_sampai'=>'date']; }
}
