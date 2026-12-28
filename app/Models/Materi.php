<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Materi extends Model
{
    protected $table = 'materi';

    protected $fillable = [
        'bab_id',
        'judul',
        'berkas',
        'tipe',
        'ukuran',
    ];

    protected function casts(): array
    {
        return [
            'ukuran' => 'integer',
        ];
    }

    public function bab()
    {
        return $this->belongsTo(Bab::class, 'bab_id');
    }

    // Bentuk ringkas untuk aplikasi: berkas tinggal di folder
    // publik 'materi', jadi URL-nya relatif terhadap asal situs.
    public function bentuk(): array
    {
        return [
            'id' => $this->id,
            'bab_id' => $this->bab_id,
            'judul' => $this->judul,
            'tipe' => $this->tipe,
            'ukuran' => $this->ukuran,
            'url' => asset('materi/' . $this->berkas),
            'path' => 'materi/' . $this->berkas,
        ];
    }
}
