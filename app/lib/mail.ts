import 'server-only';
import nodemailer from 'nodemailer';

type PayoutEmail = {
  requestId: string;
  username: string;
  amount: number;
  bank: string;
  accountNumber: string;
  accountHolder: string;
  remainingBalance: number;
  photoCount: number;
  adminUrl: string;
};

export async function sendPayoutNotification(data: PayoutEmail) {
  const user = process.env.GMAIL_USER;
  const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, '');
  const recipient = process.env.NOTIFY_EMAIL;
  if (!user || !appPassword || !recipient) {
    throw new Error('Thiếu GMAIL_USER, GMAIL_APP_PASSWORD hoặc NOTIFY_EMAIL trong .env.local');
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass: appPassword },
  });

  const money = (value: number) => `${value.toLocaleString('vi-VN')}đ`;
  await transporter.sendMail({
    from: `MiniGame <${user}>`,
    to: recipient,
    subject: `[MiniGame] Yêu cầu rút tiền mới - ${data.username}`,
    text: [
      'Có yêu cầu rút tiền mới từ MiniGame.',
      `Mã yêu cầu: ${data.requestId}`,
      `Người chơi: ${data.username}`,
      `Số tiền: ${money(data.amount)}`,
      `Ngân hàng: ${data.bank}`,
      `Số tài khoản: ${data.accountNumber}`,
      `Chủ tài khoản: ${data.accountHolder}`,
      `Số dư còn lại: ${money(data.remainingBalance)}`,
      `Số ảnh đã gửi: ${data.photoCount}`,
      `Quản trị: ${data.adminUrl}`,
    ].join('\n'),
  });
}
