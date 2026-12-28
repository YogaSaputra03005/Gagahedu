<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class HasilSesi extends Model
{
    protected $table = 'hasil_sesi';

    protected $fillable = [
        'kelas_id',
        'murid_id',
        'bab_id',
        'bab_judul',
        'mode',
        'permainan',
        'skor',
        'jumlah_benar',
        'total_soal',
        'detail',
    ];

    protected function casts(): array
    {
        return [
            'skor' => 'array',
            'detail' => 'array',
        ];
    }

    public function kelas()
    {
        return $this->belongsTo(Kelas::class, 'kelas_id');
    }

    public function murid()
    {
        return $this->belongsTo(Murid::class, 'murid_id');
    }

    public function bab()
    {
        return $this->belongsTo(Bab::class, 'bab_id');
    }
}
