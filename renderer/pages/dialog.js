import dynamic from 'next/dynamic';

export default dynamic(async () => import('../views/dialog'), {ssr: false});
