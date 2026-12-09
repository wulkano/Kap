import dynamic from 'next/dynamic';

export default dynamic(async () => import('../client-pages/exports'), {ssr: false});
