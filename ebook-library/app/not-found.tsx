import Link from "next/link";

export default function NotFound() {
  return (
    <div className="site">
      <main className="wrap site-main">
        <div className="welcome">
          <h1>찾는 책이 여기 없어요</h1>
          <p>주소가 바뀌었거나 책이 내려갔을 수 있어요.</p>
          <Link className="btn primary" href="/">
            책장으로 가기
          </Link>
        </div>
      </main>
    </div>
  );
}
