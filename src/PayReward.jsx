import { Link } from './ui.jsx'

// Old landlord payment links (/pay/...). Findam no longer collects referral rewards:
// the landlord pays the person who referred them directly.
export default function PayReward({ navigate }) {
  return <section className="shell section narrow">
    <p className="kicker">REFERRAL REWARD</p>
    <h1 className="page-title">This payment link is no longer used</h1>
    <p className="lead">Findam does not collect referral rewards any more. The person who referred you will contact you directly to agree their reward. Thank you for listing your homes on Findam.</p>
    <div className="empty-actions left"><Link to="/" navigate={navigate} className="primary">Go to Findam</Link></div>
  </section>
}
