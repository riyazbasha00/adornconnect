import React, { useState } from 'react';
import { SEO } from '../components/SEO';
import './AmcServices.css';

// Section 2: Benefit Cards
const AMC_BENEFITS = [
  {
    id: 1,
    title: 'Preventive Maintenance',
    text: 'Identify potential problems before they disrupt operations.',
    icon: 'fa-shield-virus',
    badge: 'Proactive'
  },
  {
    id: 2,
    title: 'Reduced Downtime',
    text: 'Minimize interruptions through scheduled maintenance and technical support.',
    icon: 'fa-stopwatch',
    badge: 'High Uptime'
  },
  {
    id: 3,
    title: 'Optimized Performance',
    text: 'Maintain efficient and reliable infrastructure.',
    icon: 'fa-tachometer-alt',
    badge: 'Speed & Scale'
  },
  {
    id: 4,
    title: 'Professional Support',
    text: 'Access technical expertise when maintenance and troubleshooting are required.',
    icon: 'fa-headset',
    badge: 'Certified Team'
  }
];

// Section 3: The 9 Service Blocks
const AMC_SERVICE_BLOCKS = [
  {
    id: '01',
    eyebrow: '01 / INFRASTRUCTURE',
    title: 'IT Infrastructure AMC',
    tagline: 'Keep Your Business Technology Running Smoothly',
    icon: 'fa-network-wired',
    accent: '#6D3BFF',
    body1: 'Your IT infrastructure connects every aspect of your business, from daily communications to critical operations. Without regular maintenance, technical issues and unexpected failures can disrupt productivity.',
    body2: 'ADORN helps maintain a stable, efficient IT environment through preventive maintenance, infrastructure monitoring and technical support.',
    benefits: [
      'Minimizes unexpected IT downtime.',
      'Improves system reliability and performance.',
      'Identifies potential issues before they escalate.'
    ]
  },
  {
    id: '02',
    eyebrow: '02 / SERVERS & STORAGE',
    title: 'Server & Storage AMC',
    tagline: 'Protect the Backbone of Your Business Operations',
    icon: 'fa-server',
    accent: '#322160',
    body1: 'Servers and storage systems manage critical applications, business data and essential operations. Hardware faults, storage failures and poor performance can result in disruptions and potential data loss.',
    body2: 'Our maintenance services focus on preserving server health, optimizing system performance and supporting reliable storage operations.',
    benefits: [
      'Reduces the risk of unexpected server failures.',
      'Maintains reliable data storage and accessibility.',
      'Supports business continuity and operational performance.'
    ]
  },
  {
    id: '03',
    eyebrow: '03 / NETWORKING',
    title: 'Network & Wireless AMC',
    tagline: 'Reliable Connectivity for a Connected Workplace',
    icon: 'fa-wifi',
    accent: '#0284c7',
    body1: 'A stable network is essential for business communication, data sharing and daily productivity. Slow connections, Wi-Fi interruptions and network failures can affect employees and customer experiences.',
    body2: 'ADORN supports LAN, WAN and wireless infrastructure through regular network assessments, troubleshooting and performance optimization.',
    benefits: [
      'Reduces network interruptions and connectivity issues.',
      'Improves wired and wireless performance.',
      'Supports stable connectivity across business locations.'
    ]
  },
  {
    id: '04',
    eyebrow: '04 / CYBERSECURITY',
    title: 'Firewall & Security AMC',
    tagline: 'Stronger Network Protection Starts with Regular Maintenance',
    icon: 'fa-shield-alt',
    accent: '#dc2626',
    body1: 'Firewalls help protect business networks from unauthorized access and cybersecurity threats. Outdated security configurations and unpatched systems may expose organizations to unnecessary risks.',
    body2: 'Our Firewall AMC helps maintain network protection through configuration reviews, firewall health checks, firmware updates and technical troubleshooting.',
    benefits: [
      'Strengthens protection against network threats.',
      'Helps reduce security risks and vulnerabilities.',
      'Supports secure and reliable network access.'
    ]
  },
  {
    id: '05',
    eyebrow: '05 / SURVEILLANCE',
    title: 'CCTV Surveillance AMC',
    tagline: 'Maintain Reliable Surveillance When It Matters Most',
    icon: 'fa-video',
    accent: '#d97706',
    body1: 'CCTV systems are essential for monitoring business premises and protecting employees, visitors and assets. Camera malfunctions, recording failures and equipment faults can compromise security.',
    body2: 'ADORN helps maintain CCTV camera functionality, recording reliability and overall surveillance performance through scheduled inspections and preventive maintenance.',
    benefits: [
      'Maintains reliable surveillance coverage.',
      'Reduces the risk of camera and recording failures.',
      'Supports consistent security monitoring.'
    ]
  },
  {
    id: '06',
    eyebrow: '06 / ACCESS CONTROL',
    title: 'ELV & Access Control AMC',
    tagline: 'Secure Access. Reliable Building Security.',
    icon: 'fa-id-card-alt',
    accent: '#059669',
    body1: 'Access control and ELV systems manage entry to buildings and restricted areas while supporting security operations. Faulty card readers, biometric devices or electronic locks can create security concerns and inconvenience.',
    body2: 'Our maintenance services help ensure that electronic access control and covered ELV systems continue to function reliably.',
    benefits: [
      'Supports controlled and secure access.',
      'Reduces equipment-related access disruptions.',
      'Maintains the reliability of building security systems.'
    ]
  },
  {
    id: '07',
    eyebrow: '07 / HARDWARE',
    title: 'Hardware Maintenance AMC',
    tagline: 'Extend Equipment Life and Reduce Unexpected Failures',
    icon: 'fa-desktop',
    accent: '#475467',
    body1: 'Computers, laptops and workstations are essential for everyday business operations. Over time, hardware components may experience reduced performance, overheating and technical faults.',
    body2: 'ADORN provides preventive hardware maintenance, diagnostics and technical troubleshooting to help businesses maintain equipment performance.',
    benefits: [
      'Helps extend equipment lifespan.',
      'Reduces unexpected hardware failures.',
      'Improves workplace productivity and reliability.'
    ]
  },
  {
    id: '08',
    eyebrow: '08 / IT SUPPORT',
    title: 'Software & IT Support AMC',
    tagline: 'Reliable IT Assistance for Everyday Productivity',
    icon: 'fa-laptop-code',
    accent: '#7c3aed',
    body1: 'Business productivity depends on properly functioning operating systems, applications and software platforms. Technical errors, compatibility issues and delayed assistance can interrupt daily workflows.',
    body2: 'ADORN provides software troubleshooting, system maintenance and technical support to help teams work efficiently with fewer disruptions.',
    benefits: [
      'Minimizes interruptions from software issues.',
      'Maintains stable and updated IT systems.',
      'Improves employee productivity through technical assistance.'
    ]
  },
  {
    id: '09',
    eyebrow: '09 / DATA PROTECTION',
    title: 'Backup & Recovery AMC',
    tagline: 'Protect Critical Data. Prepare for the Unexpected.',
    icon: 'fa-database',
    accent: '#FF4E8A',
    body1: 'Business data is one of an organization\'s most valuable assets. Hardware failures, accidental deletion and backup errors can lead to data loss and significant operational disruption.',
    body2: 'Our Backup & Recovery AMC supports dependable data protection through backup monitoring, restoration checks and disaster recovery readiness assessments.',
    benefits: [
      'Helps reduce the risk of data loss.',
      'Improves preparedness for unexpected IT incidents.',
      'Supports reliable data recovery and business continuity.'
    ]
  }
];

// Section 4: What AMC Contracts Cover (6 cards, 3x2)
const CONTRACT_COVERAGE = [
  {
    id: 1,
    title: 'Preventive Maintenance',
    text: 'Scheduled inspections to identify potential system issues before failures occur.',
    icon: 'fa-clipboard-check'
  },
  {
    id: 2,
    title: 'Remote & On-Site Assistance',
    text: 'Technical troubleshooting and maintenance support as defined in your agreement.',
    icon: 'fa-headset'
  },
  {
    id: 3,
    title: 'System Health Checks',
    text: 'Regular assessments of covered IT equipment and infrastructure performance.',
    icon: 'fa-heartbeat'
  },
  {
    id: 4,
    title: 'Security & Firmware Updates',
    text: 'Assistance with applicable software patches, firmware updates and security maintenance.',
    icon: 'fa-shield-virus'
  },
  {
    id: 5,
    title: 'Technical Troubleshooting',
    text: 'Diagnosis and resolution of covered hardware, software and connectivity issues.',
    icon: 'fa-tools'
  },
  {
    id: 6,
    title: 'Maintenance Reporting',
    text: 'Documented maintenance activities, system observations and improvement recommendations.',
    icon: 'fa-file-invoice'
  }
];

// Section 5: Why Choose ADORN (4 cards, 2x2)
const WHY_CHOOSE_REASONS = [
  {
    id: 1,
    title: 'Experienced Technical Team',
    text: 'Our team brings practical expertise across server infrastructure, networking, cybersecurity, CCTV and ELV systems.',
    icon: 'fa-users-cog'
  },
  {
    id: 2,
    title: 'Comprehensive IT Coverage',
    text: 'Access maintenance support across multiple technology systems through one service provider.',
    icon: 'fa-layer-group'
  },
  {
    id: 3,
    title: 'Proactive Maintenance Approach',
    text: 'Scheduled inspections and preventive maintenance help identify issues before they cause significant disruptions.',
    icon: 'fa-chart-line'
  },
  {
    id: 4,
    title: 'Customized AMC Solutions',
    text: 'Flexible maintenance scopes designed around your business infrastructure, equipment and operational requirements.',
    icon: 'fa-sliders-h'
  }
];

// Section 6: Industries We Support (6 tiles, icon + label only)
const INDUSTRIES = [
  { id: 1, label: 'Corporate Offices', icon: 'fa-building' },
  { id: 2, label: 'Hotels & Hospitality', icon: 'fa-hotel' },
  { id: 3, label: 'Schools & Education', icon: 'fa-graduation-cap' },
  { id: 4, label: 'Healthcare Facilities', icon: 'fa-hospital' },
  { id: 5, label: 'Retail & Commercial', icon: 'fa-shopping-bag' },
  { id: 6, label: 'Residential Properties', icon: 'fa-home' }
];

// Section 7: FAQs
const FAQS = [
  {
    q: 'What is an Annual Maintenance Contract (AMC)?',
    a: 'An AMC is a maintenance agreement that provides scheduled inspections, preventive servicing and technical assistance for covered IT equipment and infrastructure over an agreed contract period.'
  },
  {
    q: 'Why does my business need an IT AMC?',
    a: 'Regular maintenance helps reduce unexpected breakdowns, maintain system performance, improve operational reliability and manage ongoing IT support requirements.'
  },
  {
    q: 'What types of equipment can be covered under an AMC?',
    a: 'Depending on the contract, coverage may include servers, storage systems, computers, network equipment, firewalls, CCTV systems, access control devices and other IT infrastructure.'
  },
  {
    q: 'Does ADORN provide both preventive and corrective maintenance?',
    a: 'AMC packages can include scheduled preventive maintenance as well as corrective troubleshooting and technical assistance, depending on the agreed scope.'
  },
  {
    q: 'Can an AMC package be customized for my business?',
    a: 'Yes. AMC coverage can be tailored based on your existing IT infrastructure, number of devices, maintenance requirements and preferred support arrangements.'
  },
  {
    q: 'Does an AMC include hardware replacement?',
    a: 'Hardware replacement, spare parts and third-party licensing are subject to the agreed contract terms and are not automatically included in every AMC package.'
  }
];

export default function AmcServices() {
  const [openFaq, setOpenFaq] = useState(0); // first item open by default
  const [showProposalModal, setShowProposalModal] = useState(false);
  const [formData, setFormData] = useState({
    companyName: '',
    contactPerson: '',
    email: '',
    phone: '',
    industry: 'Corporate Offices',
    devicesCount: '10-50 Devices',
    selectedServices: ['IT Infrastructure AMC'],
    notes: ''
  });
  const [submitted, setSubmitted] = useState(false);

  const toggleFaq = (index) => {
    setOpenFaq(prev => (prev === index ? null : index));
  };

  const scrollToServices = (e) => {
    e.preventDefault();
    const el = document.getElementById('amc-services');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const scrollToProposal = (e) => {
    e.preventDefault();
    const el = document.getElementById('proposal-form');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      setShowProposalModal(true);
    }
  };

  const handleServiceCheckbox = (serviceTitle) => {
    setFormData(prev => {
      const exists = prev.selectedServices.includes(serviceTitle);
      return {
        ...prev,
        selectedServices: exists
          ? prev.selectedServices.filter(s => s !== serviceTitle)
          : [...prev.selectedServices, serviceTitle]
      };
    });
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    setSubmitted(true);
  };

  const openWhatsAppInquiry = () => {
    const text = `Hello ADORN Team, I would like to request an AMC Proposal for ${formData.companyName || 'our company'}. Services of interest: ${formData.selectedServices.join(', ')}. Contact: ${formData.contactPerson} (${formData.phone}).`;
    window.open(`https://wa.me/971526387275?text=${encodeURIComponent(text)}`, '_blank');
  };

  // Structured Data Schema for FAQPage
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map(faq => ({
      '@type': 'Question',
      name: faq.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.a
      }
    }))
  };

  return (
    <div className="amc-page">
      <SEO
        title="IT AMC Services UAE — Comprehensive Annual Maintenance Contracts"
        description="Comprehensive IT Annual Maintenance Contract (AMC) services in Dubai & UAE. Preventive maintenance for servers, network, firewalls, CCTV surveillance, access control and IT hardware."
        url="/amc-services"
        jsonLd={faqSchema}
      />

      {/* ══════════════════════════════════════════════════════════════
          1. HERO BANNER
      ══════════════════════════════════════════════════════════════ */}
      <section className="amc-hero">
        <div className="amc-hero-pattern"></div>
        <div className="container amc-hero-container">
          <div className="amc-hero-badge">
            <i className="fas fa-certificate"></i>
            <span>IT MAINTENANCE & SUPPORT SOLUTIONS IN THE UAE</span>
          </div>
          <h1 className="amc-hero-title">
            Reliable IT Maintenance. <span className="amc-grad-text">Uninterrupted Business Performance.</span>
          </h1>
          <h2 className="amc-hero-sub">
            Protect Your Infrastructure. Prevent Downtime. Keep Your Business Running.
          </h2>
          <div className="amc-hero-body">
            <p>
              Technology is the backbone of every modern business. Even minor IT disruptions can impact productivity, security and daily operations.
            </p>
            <p>
              At ADORN, we provide comprehensive Annual Maintenance Contract (AMC) services designed to keep your IT infrastructure secure, efficient and reliable. From servers and networks to cybersecurity and surveillance systems, our maintenance solutions help businesses minimize downtime and maintain consistent performance.
            </p>
          </div>
          <div className="amc-hero-actions">
            <a href="#proposal-form" onClick={scrollToProposal} className="btn-amc-primary">
              <i className="fas fa-file-contract"></i>
              <span>Request an AMC Proposal</span>
            </a>
            <a href="#amc-services" onClick={scrollToServices} className="btn-amc-secondary">
              <i className="fas fa-layer-group"></i>
              <span>Explore Our Services</span>
            </a>
          </div>

          <div className="amc-hero-highlights">
            <div className="amc-hl-item">
              <i className="fas fa-shield-alt"></i>
              <span>Proactive Preventive Care</span>
            </div>
            <div className="amc-hl-item">
              <i className="fas fa-clock"></i>
              <span>Rapid Response SLAs</span>
            </div>
            <div className="amc-hl-item">
              <i className="fas fa-map-marker-alt"></i>
              <span>UAE-Wide On-Site Support</span>
            </div>
            <div className="amc-hl-item">
              <i className="fas fa-user-check"></i>
              <span>Certified Engineers</span>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════
          2. INTRODUCTION – WHAT IS AN IT AMC?
      ══════════════════════════════════════════════════════════════ */}
      <section className="amc-section amc-intro-section" id="what-is-amc">
        <div className="container">
          <div className="amc-intro-header text-center">
            <span className="amc-eyebrow">PREVENTIVE IT CARE</span>
            <h2 className="amc-sec-title">
              Your Technology Needs More Than Repairs. <span className="amc-hl">It Needs Preventive Care.</span>
            </h2>
            <div className="amc-intro-body">
              <p>
                An Annual Maintenance Contract (AMC) is a structured maintenance and technical support agreement designed to ensure that your business technology continues to operate efficiently throughout the year.
              </p>
              <p>
                Instead of waiting for systems to fail, an AMC focuses on preventive maintenance, scheduled inspections, timely troubleshooting and ongoing technical assistance.
              </p>
              <p>
                At ADORN, we help organizations maintain their IT infrastructure with customized maintenance solutions that support operational reliability, system security and long-term performance.
              </p>
            </div>
          </div>

          {/* 4 Benefit Cards (single row / 2x2 grid) */}
          <div className="amc-benefits-grid">
            {AMC_BENEFITS.map((item) => (
              <div key={item.id} className="amc-benefit-card">
                <div className="amc-card-top">
                  <div className="amc-card-icon">
                    <i className={`fas ${item.icon}`}></i>
                  </div>
                  <span className="amc-benefit-badge">{item.badge}</span>
                </div>
                <h3 className="amc-benefit-title">{item.title}</h3>
                <p className="amc-benefit-text">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════
          3. OUR AMC SERVICES (9 SERVICE BLOCKS)
      ══════════════════════════════════════════════════════════════ */}
      <section className="amc-section amc-services-section" id="amc-services">
        <div className="container">
          <div className="amc-sec-header text-center">
            <span className="amc-eyebrow">COMPREHENSIVE IT MAINTENANCE SOLUTIONS</span>
            <h2 className="amc-sec-title">
              One Trusted Partner for Your <span className="amc-hl">Complete IT Infrastructure</span>
            </h2>
            <p className="amc-sec-lead">
              ADORN offers a wide range of Annual Maintenance Contract services tailored to the technology requirements of businesses across the UAE. Our solutions cover the essential systems that support your daily operations, connectivity, security and business continuity.
            </p>
          </div>

          <div className="amc-services-grid">
            {AMC_SERVICE_BLOCKS.map((service) => (
              <article key={service.id} className="amc-service-card" style={{ '--accent': service.accent }}>
                <div className="amc-svc-header">
                  <div className="amc-svc-top-row">
                    <span className="amc-svc-eyebrow">{service.eyebrow}</span>
                    <div className="amc-svc-icon-wrap">
                      <i className={`fas ${service.icon}`}></i>
                    </div>
                  </div>
                  <h3 className="amc-svc-title">{service.title}</h3>
                  <p className="amc-svc-tagline">{service.tagline}</p>
                </div>

                <div className="amc-svc-body">
                  <p className="amc-svc-p">{service.body1}</p>
                  <p className="amc-svc-p">{service.body2}</p>
                </div>

                <div className="amc-svc-benefits">
                  <h4 className="amc-benefits-label">
                    <i className="fas fa-check-circle"></i> Key Benefits
                  </h4>
                  <ul className="amc-benefits-list">
                    {service.benefits.map((b, i) => (
                      <li key={i}>
                        <span className="amc-bullet-dot"></span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="amc-svc-footer">
                  <button
                    type="button"
                    className="amc-svc-btn"
                    onClick={() => {
                      setFormData(prev => ({
                        ...prev,
                        selectedServices: prev.selectedServices.includes(service.title)
                          ? prev.selectedServices
                          : [...prev.selectedServices, service.title]
                      }));
                      const el = document.getElementById('proposal-form');
                      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                  >
                    <span>Inquire for {service.title}</span>
                    <i className="fas fa-arrow-right"></i>
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════
          4. WHAT OUR AMC CONTRACTS COVER (3x2 GRID + NOTE)
      ══════════════════════════════════════════════════════════════ */}
      <section className="amc-section amc-coverage-section" id="amc-coverage">
        <div className="container">
          <div className="amc-sec-header text-center">
            <span className="amc-eyebrow">SERVICE SCOPE & DELIVERABLES</span>
            <h2 className="amc-sec-title">
              Comprehensive Maintenance. <span className="amc-hl">Tailored to Your Business.</span>
            </h2>
            <p className="amc-sec-lead">
              Every business has different IT requirements. ADORN offers customized AMC solutions based on your infrastructure, operational needs and agreed service coverage.
            </p>
          </div>

          <div className="amc-coverage-grid">
            {CONTRACT_COVERAGE.map((item) => (
              <div key={item.id} className="amc-coverage-card">
                <div className="amc-cov-icon">
                  <i className={`fas ${item.icon}`}></i>
                </div>
                <div className="amc-cov-content">
                  <h3 className="amc-cov-title">{item.title}</h3>
                  <p className="amc-cov-text">{item.text}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="amc-coverage-note">
            <i className="fas fa-info-circle"></i>
            <p>
              <strong>Note:</strong> Maintenance frequency, support availability, response times, spare parts and service exclusions are defined in the agreed AMC scope and service level agreement.
            </p>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════
          5. WHY CHOOSE ADORN FOR AMC SERVICES? (4 CARDS)
      ══════════════════════════════════════════════════════════════ */}
      <section className="amc-section amc-why-section" id="why-choose-adorn">
        <div className="container">
          <div className="amc-sec-header text-center">
            <span className="amc-eyebrow">YOUR TRUSTED IT PARTNER</span>
            <h2 className="amc-sec-title">
              The Right Support for Your <span className="amc-hl">Critical IT Infrastructure</span>
            </h2>
            <p className="amc-sec-lead">
              We understand how important reliable technology is to business operations. Our approach focuses on proactive maintenance, professional technical assistance and long-term infrastructure performance.
            </p>
          </div>

          <div className="amc-why-grid">
            {WHY_CHOOSE_REASONS.map((reason) => (
              <div key={reason.id} className="amc-why-card">
                <div className="amc-why-icon-wrap">
                  <i className={`fas ${reason.icon}`}></i>
                </div>
                <h3 className="amc-why-title">{reason.title}</h3>
                <p className="amc-why-text">{reason.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════
          6. INDUSTRIES WE SUPPORT (6 TILES)
      ══════════════════════════════════════════════════════════════ */}
      <section className="amc-section amc-industries-section" id="industries">
        <div className="container">
          <div className="amc-sec-header text-center">
            <span className="amc-eyebrow">SECTOR EXPERTISE</span>
            <h2 className="amc-sec-title">
              IT Maintenance Solutions for <span className="amc-hl">Businesses Across the UAE</span>
            </h2>
            <p className="amc-sec-lead">
              Our IT maintenance services support organizations across a variety of industries, helping maintain essential infrastructure, connectivity and security systems.
            </p>
          </div>

          <div className="amc-industries-grid">
            {INDUSTRIES.map((ind) => (
              <div key={ind.id} className="amc-ind-tile">
                <div className="amc-ind-icon">
                  <i className={`fas ${ind.icon}`}></i>
                </div>
                <h3 className="amc-ind-label">{ind.label}</h3>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════
          7. FREQUENTLY ASKED QUESTIONS (ACCORDION)
      ══════════════════════════════════════════════════════════════ */}
      <section className="amc-section amc-faq-section" id="faq">
        <div className="container">
          <div className="amc-sec-header text-center">
            <span className="amc-eyebrow">COMMON QUESTIONS</span>
            <h2 className="amc-sec-title">
              Frequently Asked <span className="amc-hl">Questions</span>
            </h2>
            <p className="amc-sec-lead">
              Everything you need to know about setting up and managing an Annual Maintenance Contract with ADORN.
            </p>
          </div>

          <div className="amc-faq-accordion">
            {FAQS.map((faq, index) => {
              const isOpen = openFaq === index;
              return (
                <div
                  key={index}
                  className={`amc-faq-item ${isOpen ? 'active' : ''}`}
                >
                  <button
                    className="amc-faq-question"
                    onClick={() => toggleFaq(index)}
                    aria-expanded={isOpen}
                    aria-controls={`faq-answer-${index}`}
                  >
                    <span className="amc-faq-qtext">{faq.q}</span>
                    <span className="amc-faq-toggle">
                      <i className={`fas fa-${isOpen ? 'minus' : 'plus'}`}></i>
                    </span>
                  </button>
                  <div
                    id={`faq-answer-${index}`}
                    className={`amc-faq-answer ${isOpen ? 'open' : ''}`}
                  >
                    <p>{faq.a}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════
          PROPOSAL REQUEST FORM (Interactive Anchor & Action Hub)
      ══════════════════════════════════════════════════════════════ */}
      <section className="amc-section amc-proposal-section" id="proposal-form">
        <div className="container">
          <div className="amc-proposal-card">
            <div className="amc-prop-left">
              <span className="amc-eyebrow" style={{ color: '#ff9a3d' }}>GET A CUSTOMIZED QUOTE</span>
              <h2>Request Your Tailored <span className="amc-hl">AMC Proposal</span></h2>
              <p>
                Fill out the details of your organization's IT setup and our technical maintenance managers will provide a personalized service level scope and quotation within 24 hours.
              </p>

              <div className="amc-prop-perks">
                <div className="amc-perk">
                  <i className="fas fa-search-plus"></i>
                  <div>
                    <strong>Free Infrastructure Audit</strong>
                    <span>Initial assessment for qualified multi-site contracts in Dubai.</span>
                  </div>
                </div>
                <div className="amc-perk">
                  <i className="fas fa-file-invoice"></i>
                  <div>
                    <strong>Flexible SLA Tiers</strong>
                    <span>Tailored for 8x5 next-business-day or 24x7 mission-critical operations.</span>
                  </div>
                </div>
                <div className="amc-perk">
                  <i className="fas fa-comments"></i>
                  <div>
                    <strong>Direct UAE Support</strong>
                    <span>No offshore call centres &mdash; direct certified engineers on site.</span>
                  </div>
                </div>
              </div>

              <div className="amc-direct-contacts">
                <a href="tel:+97145809174" className="amc-dc-link">
                  <i className="fas fa-phone-alt"></i> +971 4 580 9174
                </a>
                <a href="mailto:sales@adorn.ae" className="amc-dc-link">
                  <i className="fas fa-envelope"></i> sales@adorn.ae
                </a>
              </div>
            </div>

            <div className="amc-prop-right">
              {submitted ? (
                <div className="amc-submitted-box text-center">
                  <div className="amc-sub-icon">
                    <i className="fas fa-check-circle"></i>
                  </div>
                  <h3>Proposal Request Received!</h3>
                  <p>
                    Thank you, <strong>{formData.contactPerson || 'valued client'}</strong>. Our IT maintenance team is reviewing your requirements for <strong>{formData.companyName || 'your organization'}</strong>.
                  </p>
                  <p className="amc-sub-hint">
                    A technical specialist will reach out to <strong>{formData.email}</strong> or <strong>{formData.phone}</strong> shortly.
                  </p>
                  <div className="amc-sub-actions">
                    <button
                      type="button"
                      className="btn-amc-primary"
                      onClick={() => setSubmitted(false)}
                    >
                      <i className="fas fa-redo"></i> Submit Another Request
                    </button>
                    <button
                      type="button"
                      className="btn-amc-whatsapp"
                      onClick={openWhatsAppInquiry}
                    >
                      <i className="fab fa-whatsapp"></i> Chat on WhatsApp Now
                    </button>
                  </div>
                </div>
              ) : (
                <form className="amc-form" onSubmit={handleFormSubmit}>
                  <h3>AMC Proposal Request Form</h3>
                  <p className="amc-form-desc">Provide your information below to receive a custom SLA & quotation.</p>

                  <div className="form-group-row">
                    <div className="amc-fg">
                      <label>Company Name *</label>
                      <input
                        type="text"
                        placeholder="e.g. Al Futtaim Group LLC"
                        required
                        value={formData.companyName}
                        onChange={e => setFormData({ ...formData, companyName: e.target.value })}
                      />
                    </div>
                    <div className="amc-fg">
                      <label>Contact Person *</label>
                      <input
                        type="text"
                        placeholder="e.g. Tariq Mansoor"
                        required
                        value={formData.contactPerson}
                        onChange={e => setFormData({ ...formData, contactPerson: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="form-group-row">
                    <div className="amc-fg">
                      <label>Email Address *</label>
                      <input
                        type="email"
                        placeholder="tariq@company.ae"
                        required
                        value={formData.email}
                        onChange={e => setFormData({ ...formData, email: e.target.value })}
                      />
                    </div>
                    <div className="amc-fg">
                      <label>Phone / WhatsApp *</label>
                      <input
                        type="tel"
                        placeholder="+971 50 123 4567"
                        required
                        value={formData.phone}
                        onChange={e => setFormData({ ...formData, phone: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="form-group-row">
                    <div className="amc-fg">
                      <label>Industry</label>
                      <select
                        value={formData.industry}
                        onChange={e => setFormData({ ...formData, industry: e.target.value })}
                      >
                        {INDUSTRIES.map(ind => (
                          <option key={ind.id} value={ind.label}>{ind.label}</option>
                        ))}
                        <option value="Other Industry">Other Industry</option>
                      </select>
                    </div>
                    <div className="amc-fg">
                      <label>Estimated Device Count</label>
                      <select
                        value={formData.devicesCount}
                        onChange={e => setFormData({ ...formData, devicesCount: e.target.value })}
                      >
                        <option value="1-10 Devices">1 - 10 Devices</option>
                        <option value="10-50 Devices">10 - 50 Devices</option>
                        <option value="50-150 Devices">50 - 150 Devices</option>
                        <option value="150+ Enterprise Devices">150+ Enterprise Devices</option>
                      </select>
                    </div>
                  </div>

                  <div className="amc-fg">
                    <label>Services of Interest (Select all that apply):</label>
                    <div className="amc-checkbox-grid">
                      {AMC_SERVICE_BLOCKS.map(svc => (
                        <label key={svc.id} className="amc-chk-label">
                          <input
                            type="checkbox"
                            checked={formData.selectedServices.includes(svc.title)}
                            onChange={() => handleServiceCheckbox(svc.title)}
                          />
                          <span>{svc.title}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="amc-fg">
                    <label>Additional Notes or Existing Issues (Optional)</label>
                    <textarea
                      rows="3"
                      placeholder="Describe your current IT environment, number of servers, camera count, or any specific challenges..."
                      value={formData.notes}
                      onChange={e => setFormData({ ...formData, notes: e.target.value })}
                    ></textarea>
                  </div>

                  <div className="amc-form-actions">
                    <button type="submit" className="btn-amc-primary btn-block">
                      <i className="fas fa-paper-plane"></i> Submit Proposal Request
                    </button>
                    <button
                      type="button"
                      className="btn-amc-whatsapp btn-block"
                      onClick={openWhatsAppInquiry}
                    >
                      <i className="fab fa-whatsapp"></i> Inquire Fast via WhatsApp
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════
          8. FINAL CALL TO ACTION (CLOSING BANNER)
      ══════════════════════════════════════════════════════════════ */}
      <section className="amc-cta-banner">
        <div className="amc-cta-overlay"></div>
        <div className="container amc-cta-container text-center">
          <span className="amc-cta-eyebrow">LET'S KEEP YOUR BUSINESS CONNECTED</span>
          <h2 className="amc-cta-title">
            Your Business Deserves IT That Works Without Interruptions.
          </h2>
          <p className="amc-cta-body">
            Don't wait for IT failures to impact your business. Partner with ADORN for preventive maintenance, technical support and customized AMC solutions tailored to your infrastructure.
          </p>

          <div className="amc-cta-action">
            <a href="#proposal-form" onClick={scrollToProposal} className="btn-amc-primary btn-cta-lg">
              <i className="fas fa-file-contract"></i>
              <span>Request Your Customized AMC Proposal Today</span>
            </a>
          </div>

          <div className="amc-cta-contacts">
            <a href="mailto:sales@adorn.ae" className="amc-contact-pill">
              <i className="fas fa-envelope"></i>
              <span>sales@adorn.ae</span>
            </a>
            <a href="tel:+97145809174" className="amc-contact-pill">
              <i className="fas fa-phone-alt"></i>
              <span>+971 4 580 9174</span>
            </a>
            <a href="https://adornconnect.com" target="_blank" rel="noopener noreferrer" className="amc-contact-pill">
              <i className="fas fa-globe"></i>
              <span>adornconnect.com</span>
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
