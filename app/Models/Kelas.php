<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Kelas extends Model
{
    protected $table = 'kelas';

    protected $fillable = [
        'guru_id',
        'nama_kelas',
        'kode_kelas',
        'aktif',
        'tingkat',
    ];

    protected function casts(): array
    {
        return [
            'aktif' => 'boolean',
            'tingkat' => 'integer',
        ];
    }

    public function guru()
    {
        return $this->belongsTo(User::class, 'guru_id');
    }

    public function murid()
    {
        return $this->hasMany(Murid::class, 'kelas_id');
    }
}
