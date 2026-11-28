import dynamic from 'next/dynamic';

export default dynamic(async () => import('../views/preferences'), {ssr: false});
