Cara kerja dari awal sampai selesai
Tahap 1 — Start New Count
Tool Keeper membuka menu Stock Reconciliation dan menekan Start New Count.

Sistem tidak langsung meminta Tool Keeper membuat daftar tools secara manual.

Sebaliknya, sistem otomatis mengambil snapshot dari seluruh tools yang berstatus aktif.

Snapshot ini menyimpan:
- Nama tools.
- Kategori dan lokasi.
- Total quantity menurut sistem.
- Available quantity menurut sistem.
- Jumlah tools yang sedang dipinjam berdasarkan transaksi berstatus borrowed.
Data snapshot disimpan sebagai satu sesi pemeriksaan di tabel tool_room_stocktakes dan detailnya di tool_room_stocktake_items. 

Contoh snapshot:
Tools	            Total	Available	Borrowed
Digital Multimeter	   5	    3	        2
Impact Drill	       4	    4	        0
Torque Wrench	       6	    5	        1
Total	               15	    12	        3

Penting: sistem hanya mengizinkan satu sesi stocktake yang masih berjalan atau menunggu approval. Ini mencegah dua sesi pemeriksaan aktif memiliki snapshot yang saling bertentangan. 

Tahap 2 — Physical Counting
Setelah sesi dibuat, seluruh tools akan tampil di daftar pemeriksaan.

Tool Keeper mendatangi lokasi penyimpanan dan menghitung unit yang tersedia secara fisik.

Contoh:
Tools	            System Available	Physical Available
Digital Multimeter	        3	                3
Impact Drill	            4	                4
Torque Wrench	            5	                4

Dalam contoh ini ditemukan satu Torque Wrench tidak berada di lokasi penyimpanan yang seharusnya.

Tool Keeper memasukkan angka 4 pada kolom Physical Available.

Sistem akan langsung menampilkan indikator selisih.

Contoh input Physical Count
Torque Wrench
Mechanical · Tool Room
System Total    Available   Borrowed
    6               5           1


Physical Available
4 unit

Variance -1
Reason wajib diisi: jelaskan mengapa satu unit tidak ditemukan.

Ada tiga hal yang harus dipahami Tool Keeper:
1. Unit yang masih dipinjam karyawan tidak perlu dihitung secara fisik di Tool Room. Sistem sudah menghitungnya berdasarkan transaksi aktif.
2. Physical Available harus merupakan unit yang benar-benar ada dan siap dipinjam.
3. Apabila ada selisih, alasan wajib dicatat sebelum submit.
Halaman menyediakan pencarian nama tools, filter kategori dan lokasi, serta pagination 20 tools per halaman. Hasil count dapat disimpan sebagian menggunakan Save Draft.  
Tahap 3 — Save Draft
Fungsi ini berguna ketika pemeriksaan tidak selesai dalam satu waktu.

Contoh:
- Total ada 100 jenis tools.
- Hari ini Tool Keeper baru memeriksa 60 jenis.
- Hasil 60 jenis tersebut disimpan.
- Pemeriksaan dilanjutkan pada kesempatan berikutnya.
Save Draft tidak mengubah stok pada tabel tools.

Data yang sudah disimpan tetap berada dalam sesi berstatus counting, sehingga bisa dilanjutkan.
Tahap 4 — Submit for Approval
Setelah semua tools selesai diperiksa, Tool Keeper menekan Submit for Approval.

Sistem menjalankan dua validasi penting:

Validasi kelengkapan

Seluruh tools di dalam snapshot harus sudah diperiksa. Kalau masih ada satu tools yang belum dihitung, submit ditolak.

Validasi selisih

Setiap tools yang mempunyai perbedaan antara stok sistem dan hasil pemeriksaan harus memiliki alasan.

Jika lolos, status sesi berubah menjadi submitted.

Mulai tahap ini, hasil count tidak dapat diedit lagi oleh Tool Keeper. 
Tahap 5 — Admin Review
Admin membuka sesi yang berstatus Pending Approval.

Admin dapat melihat:
- Siapa yang membuat sesi.
- Kapan pemeriksaan dimulai dan disubmit.
- Berapa tools yang sudah diperiksa.
- Berapa baris yang memiliki selisih.
- Hasil physical count masing-masing tools.
- Alasan setiap selisih.
Admin memiliki dua pilihan.

Approve & Apply Stock

Admin menyetujui hasil pemeriksaan. Database kemudian memperbarui saldo inventaris.

Reject

Admin menolak hasil pemeriksaan dan wajib mengisi catatan penolakan. Stok sistem tidak berubah.

4. Bagaimana sistem menghitung stok setelah approval?
Ini bagian paling penting secara teknis.

Rumus yang digunakan:

New Available=Physical Available

New Total=Physical AvailableActive Borrowed

5. Kontrol keamanan dan integritas data
Ada beberapa perlindungan yang sudah ditanamkan dalam SQL migration.

A. One Active Stocktake

Hanya boleh ada satu sesi berstatus counting atau submitted.

Tujuannya menghindari dua proses pemeriksaan yang memiliki snapshot berbeda dan saling bertabrakan. 

B. Snapshot Validation

Misalkan:
- Tool Keeper mulai menghitung.
- Snapshot mencatat Available = 5.
- Ketika pemeriksaan berlangsung, ada karyawan meminjam satu unit.
- Stok sekarang menjadi Available = 4.
Ketika Admin mencoba approval, sistem akan mendeteksi bahwa kondisi sekarang berbeda dari snapshot.

Approval ditolak dan pemeriksaan harus diulang.

Ini mencegah sistem menerapkan hasil pemeriksaan yang sudah kedaluwarsa. 

C. Transactional Approval

Penerapan perubahan stok dilakukan dalam satu transaksi PostgreSQL.

Jika terjadi error ketika proses approval, seluruh perubahan database dibatalkan. Jadi tidak ada kondisi sebagian tools sudah dikoreksi sementara sebagian lainnya belum.

D. Permission Control

Berdasarkan SQL dan implementasi yang kita pasang:
Aktivitas	Tool Keeper	Admin
Membuat stocktake	Ya	Ya
Input physical count	Ya	Ya
Save Draft	Ya	Ya
Submit	Ya	Ya
Melihat histori	Sesuai akses sesi	Semua sesi
Approve	Tidak	Ya
Reject	Tidak	Ya
Cancel sesi sendiri	Ya	Ya
Hak akses tersebut diperiksa melalui RPC, bukan sekadar menyembunyikan tombol. 

Satu catatan: Admin saat ini boleh melakukan count sekaligus approval. Jadi pemisahan tugas antara Tool Keeper dan Admin sudah berjalan, tetapi sistem belum memaksa orang yang melakukan count harus berbeda dari orang yang menyetujui. Kalau perusahaan mengharuskan maker-checker yang ketat, kita perlu menambahkan validasi tersebut.
6. Cara penggunaan dalam operasional Tool Room
Saya menyarankan prosedur operasional berikut.
SOP — Tool Room Stock Reconciliation
1. Persiapan pemeriksaan
   
   Tool Keeper memastikan tidak ada perpindahan tools yang tidak tercatat dan lokasi penyimpanan sudah jelas.
2. Mulai pemeriksaan
   
   Tool Keeper login dan menekan Start New Count.
   
   Sistem mengambil snapshot seluruh tools aktif.
3. Pemeriksaan fisik
   
   Hitung tools berdasarkan nama dan lokasi yang terdaftar. Catat hanya unit yang secara fisik tersedia dan siap dipinjam.
4. Pencatatan selisih
   
   Semua perbedaan jumlah harus diperiksa dan diberi alasan. Jangan langsung menganggap tools hilang.
5. Submit hasil pemeriksaan
   
   Pastikan seluruh tools selesai dihitung, lalu submit.
6. Review dan approval
   
   Admin memeriksa hasil fisik, alasan selisih, dan kondisi aktual sebelum menyetujui.
7. Verifikasi pasca approval
   
   Periksa Tool List dan laporan untuk memastikan stok sudah diperbarui sesuai hasil yang disetujui.

Untuk penerapannya, saya menyarankan pemeriksaan berkala bulanan sebagai baseline, kemudian ditambah pemeriksaan khusus ketika ada indikasi kehilangan, ketidaksesuaian saldo, pergantian personel Tool Keeper, atau pemeriksaan inventaris perusahaan.
7. Hal yang perlu kita pahami sebagai keterbatasan sistem saat ini
Saya ingin menekankan tiga batasan agar penggunaannya tidak salah.

Pertama — Tools rusak dan under repair belum terakomodasi.

Model stok saat ini hanya memiliki dua kondisi:
- Available.
- Borrowed.
Belum ada bucket untuk Damaged, Missing, atau Under Repair.

Misalnya ada 2 unit Impact Drill, satu masih bagus dan satu rusak. Jika hanya satu unit yang siap dipinjam, jangan langsung melakukan approval dengan physical available = 1 tanpa memodelkan kondisi unit rusak tersebut. Sistem akan menghitung total inventaris menjadi satu unit, yang berpotensi menghapus unit rusak dari catatan inventaris.

Kedua — Stocktake saat ini mencakup seluruh tools aktif.

Filter lokasi dan kategori di halaman hanya membantu pencarian dan navigasi. Filter tersebut tidak membatasi scope pemeriksaan. Semua tools dalam snapshot tetap wajib dihitung sebelum submit.

Jadi ini belum merupakan sistem cycle count per lokasi.

Ketiga — Histori audit masih berupa hasil akhir per item.

Sistem menyimpan siapa yang terakhir mencatat count pada item, alasan selisih, pembuat sesi, dan Admin yang melakukan review. Namun belum mencatat setiap perubahan input secara berurutan seperti audit log per aktivitas.

Kesimpulan

Stock Reconciliation bukan alat untuk membuat angka database terlihat sesuai dengan kondisi lapangan. Stock Reconciliation adalah mekanisme untuk memastikan setiap perbedaan antara catatan sistem dan kondisi fisik dapat ditemukan, dijelaskan, diperiksa, dan disetujui sebelum saldo inventaris berubah.