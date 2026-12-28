<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Bab extends Model
{
    protected $table = 'bab';

    protected $fillable = [
        'pemilik_id',
        'kelas',
        'semester',
        'judul',
        'urutan',
        'terkunci',
        'kelas_id',
        'level',
        'mode_jawab',
        'video_url',
        'sumber_template_id',
    ];

    protected function casts(): array
    {
        return [
            'terkunci' => 'boolean',
            'level' => 'integer',
        ];
    }

    public function soal()
    {
        return $this->hasMany(Soal::class, 'bab_id');
    }

    public function materi()
    {
        return $this->hasMany(Materi::class, 'bab_id');
    }
}
