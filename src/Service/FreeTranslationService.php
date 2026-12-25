<?php

namespace App\Service;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Translation\TranslatorBagInterface;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * French versions of the English texts of the space database.
 *
 * The translations written by hand come first (translations/wiki.fr.yaml), then the few sentences
 * the source repeats for each spacecraft. A new text goes through a free Google endpoint, which
 * often refuses: the English text is then shown, and the request is tried again later.
 */
class FreeTranslationService
{
    private const PATTERNS = [
        '/^(Progress MS-\d+) is a Progress spacecraft used by Roscosmos to resupply the International Space Station \(ISS\)\.$/' => '$1 est un vaisseau Progress utilisé par Roscosmos pour ravitailler la Station spatiale internationale (ISS).',
        '/^Soyuz capsule for the (MS-\d+) mission to the ISS\.$/' => "Capsule Soyouz de la mission $1 vers l'ISS.",
        '/^Crew Dragon spacecraft first used for (.+)\.$/' => 'Vaisseau Crew Dragon, utilisé pour la première fois lors de la mission $1.',
    ];

    public function __construct(
        private readonly HttpClientInterface $client,
        private readonly CacheInterface $cache,
        #[Autowire(service: 'translator')] private readonly TranslatorBagInterface $translator,
    ) {
    }

    public function translate(?string $text, string $targetLang = 'fr', string $sourceLang = 'en'): string
    {
        $source = trim(preg_replace('/\s+/u', ' ', $text ?? '') ?? '');
        if ($source === '') {
            return $text ?? '';
        }

        $catalogue = $this->translator->getCatalogue($targetLang);
        foreach ([$source, 'text.' . md5($source)] as $key) {
            if ($catalogue->defines($key, 'wiki')) {
                return $catalogue->get($key, 'wiki');
            }
        }
        if ($targetLang === 'fr') {
            foreach (self::PATTERNS as $pattern => $sentence) {
                if (preg_match($pattern, $source)) {
                    return preg_replace($pattern, $sentence, $source);
                }
            }
        }

        $translated = $this->cache->get('wiki_tr_' . md5($source . '_' . $targetLang), function (ItemInterface $item) use ($text, $targetLang, $sourceLang) {
            $result = $this->request($text, $targetLang, $sourceLang);
            // A refusal is only remembered for an hour, so that pages stay fast without staying in English
            $item->expiresAfter($result === null ? 3600 : 3600 * 24 * 180);

            return $result;
        });

        return $translated ?? $text;
    }

    private function request(string $text, string $targetLang, string $sourceLang): ?string
    {
        try {
            $response = $this->client->request('GET', 'https://translate.googleapis.com/translate_a/single', [
                'query' => ['client' => 'gtx', 'sl' => $sourceLang, 'tl' => $targetLang, 'dt' => 't', 'q' => $text],
                'timeout' => 4,
                'max_duration' => 6,
            ]);
            if ($response->getStatusCode() !== 200) {
                return null;
            }
            $parts = $response->toArray()[0] ?? null;
            $result = is_array($parts) ? implode('', array_filter(array_column($parts, 0), 'is_string')) : '';

            return $result === '' ? null : $result;
        } catch (ExceptionInterface) {
            return null;
        }
    }
}
