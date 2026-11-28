import dynamic from 'next/dynamic';

export default dynamic(async () => import('../views/config'), {ssr: false});
