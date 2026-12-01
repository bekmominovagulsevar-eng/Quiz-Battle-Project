# Quiz Battle

Kahoot uslubidagi jonli viktorina platformasi. Node.js + Express + Socket.IO, ma'lumotlar JSON faylda saqlanadi.

## Talablar
- Node.js 18 yoki undan yangi
- Visual Studio Code

## Ishga tushirish
1. Papkani VS Code orqali oching.
2. Terminal > New Terminal.
3. `npm install` buyrug'ini bajaring.
4. `npm start` buyrug'ini bajaring.
5. Brauzerda `http://localhost:3000` manzilini oching.

## Bir nechta qurilmada sinash
Barcha qurilmalar bir Wi-Fi tarmog'ida bo'lsin. Server ishlayotgan kompyuterning lokal IP manzilini toping (`ipconfig`), masalan `192.168.1.15`. Telefonlarda `http://192.168.1.15:3000` ni oching. Windows Firewall so'rasa, Node.js uchun Private networks ruxsatini bering.

## Muhim
- O'qituvchi va talaba akkauntlari alohida ro'yxatdan o'tadi.
- Demo loyihada rol tanlash ro'yxatdan o'tish paytida ochiq. Haqiqiy ta'lim muhitida o'qituvchi rolini administrator tasdiqlashi kerak.
- JSON fayl kichik demo va o'quv loyihasi uchun. Katta auditoriya va internetga ochiq ishlab chiqarish muhiti uchun PostgreSQL/Firebase, HTTPS, rate limiting va kuchli admin nazorati qo'shish tavsiya etiladi.
- PIN-kodlar faol o'yinlar uchun yaratiladi. Server qayta ishga tushsa, faol o'yinlar yopiladi; akkauntlar va testlar saqlanadi.
